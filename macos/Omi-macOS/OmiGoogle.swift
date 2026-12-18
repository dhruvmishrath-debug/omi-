import AppKit
import Network
import CryptoKit
import Security
import React

private struct LoginError: LocalizedError {
  let errorDescription: String?
  init(_ text: String) { errorDescription = text }
}

private func base64url(_ bytes: Data) -> String {
  bytes.base64EncodedString().replacingOccurrences(of: "+", with: "-")
    .replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
}

private func randomValue() -> String {
  base64url(Data((0..<32).map { _ in UInt8.random(in: 0...255) }))
}

// Only the system browser sees the password. The one-use callback accepts
// connections on IPv4 loopback and ignores requests without our random state.
private final class GoogleCallback {
  private let listener: NWListener
  private let state = randomValue()
  let verifier = randomValue()
  private var pending: CheckedContinuation<[String:String], Error>?

  init() throws {
    let params = NWParameters.tcp
    params.requiredLocalEndpoint = .hostPort(host: "127.0.0.1", port: .any)
    listener = try NWListener(using: params)
  }

  private func finish(_ result: Result<[String:String], Error>) {
    guard let callback = pending else { return }
    pending = nil
    listener.cancel()
    callback.resume(with: result)
  }

  private func receive(_ connection: NWConnection, _ previous: Data = Data()) {
    connection.receive(minimumIncompleteLength: 1, maximumLength: 8192) { [weak self] bytes, _, done, error in
      guard let self, pending != nil, let bytes, error == nil else { connection.cancel(); return }
      let data = previous + bytes
      let request = String(decoding: data, as: UTF8.self)
      if !request.contains("\r\n\r\n"), !done, data.count < 8192 {
        receive(connection, data)
        return
      }
      let words = request.split(separator: " ", maxSplits: 2)
      guard words.count == 3, words[0] == "GET",
            let parts = URLComponents(string: String(words[1])), parts.path == "/callback",
            let fields = parts.queryItems,
            fields.first(where: { $0.name == "state" })?.value == state,
            let port = listener.port else { connection.cancel(); return }
      let code = fields.first(where: { $0.name == "code" })?.value
      let message = code == nil ? "Sign-in cancelled." : "Return to Omi to finish signing in."
      let response = "HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n" + message
      connection.send(content: Data(response.utf8), completion: .contentProcessed { _ in connection.cancel() })
      guard let code, !code.isEmpty else { finish(.failure(LoginError("Sign-in cancelled or denied."))); return }
      finish(.success(["code": code, "code_verifier": verifier, "grant_type": "authorization_code",
                       "redirect_uri": "http://127.0.0.1:\(port)/callback"]))
    }
    DispatchQueue.main.asyncAfter(deadline: .now() + 8) { connection.cancel() }
  }

  @MainActor func run(client: String) async throws -> [String:String] {
    try await withCheckedThrowingContinuation { callback in
      pending = callback
      listener.newConnectionHandler = { [weak self] connection in
        connection.start(queue: .main)
        self?.receive(connection)
      }
      listener.stateUpdateHandler = { [weak self] status in
        guard let self else { return }
        switch status {
        case .ready:
          guard let port = listener.port else { return }
          var url = URLComponents(string: "https://accounts.google.com/o/oauth2/v2/auth")!
          url.queryItems = ["client_id":client, "redirect_uri":"http://127.0.0.1:\(port)/callback",
            "scope":"openid email profile https://www.googleapis.com/auth/drive.appdata", "response_type":"code", "state":state,
            "access_type":"offline", "prompt":"select_account consent", "code_challenge_method":"S256",
            "code_challenge":base64url(Data(SHA256.hash(data: Data(verifier.utf8))))].map { URLQueryItem(name:$0.key,value:$0.value) }
          guard let link = url.url, NSWorkspace.shared.open(link) else {
            finish(.failure(LoginError("Could not open your browser."))); return
          }
        case .failed: finish(.failure(LoginError("Could not start local sign-in.")))
        default: break
        }
      }
      listener.start(queue: .main)
      DispatchQueue.main.asyncAfter(deadline: .now() + 180) { [self] in
        finish(.failure(LoginError("Google sign-in timed out. Try again.")))
      }
    }
  }
}

@objc(OmiGoogle)
final class OmiGoogle: NSObject {
  static func requiresMainQueueSetup() -> Bool { false }
  private var client: String {
    let envURL = FileManager.default.homeDirectoryForCurrentUser
      .appendingPathComponent("Library/Application Support/Omi/.env")
    guard let contents = try? String(contentsOf: envURL, encoding: .utf8) else { return "" }
    for line in contents.split(whereSeparator: \.isNewline) {
      let parts = line.split(separator: "=", maxSplits: 1).map(String.init)
      if parts.count == 2, parts[0].trimmingCharacters(in: .whitespaces) == "GOOGLE_DESKTOP_CLIENT_ID" {
        return parts[1].trimmingCharacters(in: .whitespacesAndNewlines).trimmingCharacters(in: CharacterSet(charactersIn: "\"'"))
      }
    }
    return ""
  }
  private var query: [String:Any] {
    [kSecClass as String:kSecClassGenericPassword, kSecAttrService as String:"Omi.Google", kSecAttrAccount as String:client]
  }

  private func clear() throws {
    let status = SecItemDelete(query as CFDictionary)
    guard status == errSecSuccess || status == errSecItemNotFound else { throw LoginError("Could not clear Google login in Keychain.") }
  }

  private func login(_ action: String) async throws -> [String:String]? {
    if action == "out" { try clear(); return nil }
    var fields: [String:String] = [:]
    if action == "restore" || action == "token" {
      var lookup = query
      lookup[kSecReturnData as String] = true
      var item: CFTypeRef?
      let result = SecItemCopyMatching(lookup as CFDictionary, &item)
      if result == errSecItemNotFound { return nil }
      guard result == errSecSuccess, let data = item as? Data, let refresh = String(data:data,encoding:.utf8)
      else { throw LoginError("Could not restore Google login from Keychain.") }
      fields = ["grant_type":"refresh_token","refresh_token":refresh]
    }
    let file = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/Omi/google-desktop.json")
    guard let data = try? Data(contentsOf:file),
          let config = try? JSONSerialization.jsonObject(with:data) as? [String:Any],
          let secret = config["client_secret"] as? String, !client.isEmpty else {
      throw LoginError("Google desktop credentials are missing on this Mac.")
    }
    if action == "in" { fields = try await GoogleCallback().run(client:client) }
    fields["client_id"] = client
    fields["client_secret"] = secret
    var request = URLRequest(url:URL(string:"https://oauth2.googleapis.com/token")!)
    request.httpMethod = "POST"
    request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField:"Content-Type")
    var body = URLComponents()
    body.queryItems = fields.map { URLQueryItem(name:$0.key,value:$0.value) }
    request.httpBody = body.percentEncodedQuery?.replacingOccurrences(of:"+",with:"%2B").data(using:.utf8)
    let session = URLSession(configuration:.ephemeral)
    defer { session.finishTasksAndInvalidate() }
    let (tokens, response) = try await session.data(for:request)
    let json = try JSONSerialization.jsonObject(with:tokens) as? [String:Any]
    guard (response as? HTTPURLResponse)?.statusCode == 200, let access = json?["access_token"] as? String else {
      if action == "restore", json?["error"] as? String == "invalid_grant" { try clear(); return nil }
      throw LoginError("Google could not authorize this login. Please try again.")
    }
    if action == "token" { return ["accessToken": access] }
    var profile = URLRequest(url:URL(string:"https://openidconnect.googleapis.com/v1/userinfo")!)
    profile.setValue("Bearer " + access, forHTTPHeaderField:"Authorization")
    let (info, http) = try await session.data(for:profile)
    guard (http as? HTTPURLResponse)?.statusCode == 200,
          let user = try JSONSerialization.jsonObject(with:info) as? [String:Any],
          user["email_verified"] as? Bool == true, let email = user["email"] as? String,
          let id = user["sub"] as? String else { throw LoginError("Google could not verify this account.") }
    if let refresh = json?["refresh_token"] as? String {
      var entry = query
      entry[kSecValueData as String] = Data(refresh.utf8)
      entry[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
      try clear()
      guard SecItemAdd(entry as CFDictionary,nil) == errSecSuccess else { throw LoginError("Could not save Google login in Keychain.") }
    }
    return ["id":id, "email":email, "name":user["name"] as? String ?? email, "photo":user["picture"] as? String ?? ""]
  }

  @objc(account:resolver:rejecter:)
  func account(_ action: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    Task {
      do { resolve(try await login(action)) }
      catch { reject("google_login", error.localizedDescription, nil) }
    }
  }
}
