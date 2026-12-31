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

  private var browser: NWConnection?
  @MainActor func reply(_ success:Bool, website:Bool = false) {
    guard let connection = browser else {return}
    browser = nil
    let title = success ? "Signed in to Omi" : "Sign-in incomplete"
    let html = """
    <!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Omi</title>
    <body style="background:#14131a;color:white;text-align:center;font:16px system-ui;padding:18vh 5vw">
    <main style="margin:auto;max-width:400px;padding:38px 20px;border:1px solid #534869;border-radius:24px;background:#211f2b">
    <strong style="color:#c5afff">OMI · MAC</strong><h1>\(title)</h1>
    <a style="display:inline-block;background:#cabaff;color:#191528;padding:14px 26px;border-radius:32px;text-decoration:none" href="omi-desktop://return">Return to Omi</a>
    <p>If the app doesn’t open, select Omi in your Dock.</p></main></body></html>
    """
    let start = website && success ? "303 See Other\r\nLocation: https://omi-workspace-delta.vercel.app/mac#return-to-omi" : "200 OK"
    let response = "HTTP/1.1 "+start+"\r\nContent-Type: text/html; charset=utf-8\r\nContent-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'\r\nReferrer-Policy: no-referrer\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n"+html
    connection.send(content: Data(response.utf8), completion: .contentProcessed { _ in connection.cancel() })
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
      self.browser = connection
      guard let code, !code.isEmpty else { Task { @MainActor in self.reply(false) };finish(.failure(LoginError("Sign-in cancelled or denied."))); return }
      finish(.success(["code": code, "code_verifier": verifier, "grant_type": "authorization_code",
                       "redirect_uri": "http://127.0.0.1:\(port)/callback"]))
    }
    DispatchQueue.main.asyncAfter(deadline: .now() + 8) { [weak self] in if self?.browser !== connection { connection.cancel() } }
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
    let override = localClient
    if !override.isEmpty { return override }
    guard let bundled = Bundle.main.object(forInfoDictionaryKey: "OmiGoogleDesktopClientID") as? String,
          bundled.hasSuffix(".apps.googleusercontent.com") else { return "" }
    return bundled
  }
  private var localClient: String {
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
    guard !client.isEmpty else {
      throw LoginError("This build is missing its Google sign-in configuration. Ask the distributor for a configured release or continue locally. Developers can set GOOGLE_DESKTOP_CLIENT_ID in the local Omi configuration.")
    }
    // Desktop OAuth clients are public clients. Google documents client_secret
    // as optional for the PKCE token exchange, so don't block sign-in if it is
    // absent. If a credentials file is present, accept only its optional secret
    // when it belongs to this same client ID.
    var clientSecret: String?
    let file = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/Omi/google-desktop.json")
    if !localClient.isEmpty, let data = try? Data(contentsOf:file),
       let root = try? JSONSerialization.jsonObject(with:data) as? [String:Any] {
      let config = (root["installed"] as? [String:Any]) ?? root
      let configuredClient = config["client_id"] as? String
      if let configuredClient, configuredClient != client {
        throw LoginError("The Google client ID in .env does not match google-desktop.json. Use credentials from the same Desktop app client.")
      }
      clientSecret = config["client_secret"] as? String
    }
    let callback = action == "in" ? try GoogleCallback() : nil
    defer { if let callback { Task { @MainActor in callback.reply(false) } } }
    if let callback { fields = try await callback.run(client:client) }
    fields["client_id"] = client
    if let clientSecret, !clientSecret.isEmpty { fields["client_secret"] = clientSecret }
    var request = URLRequest(url:URL(string:"https://oauth2.googleapis.com/token")!)
    request.httpMethod = "POST"
    request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField:"Content-Type")
    var body = URLComponents()
    body.queryItems = fields.map { URLQueryItem(name:$0.key,value:$0.value) }
    request.httpBody = body.percentEncodedQuery?.replacingOccurrences(of:"+",with:"%2B").data(using:.utf8)
    let configuration = URLSessionConfiguration.ephemeral
    configuration.timeoutIntervalForRequest = 25
    configuration.timeoutIntervalForResource = 40
    let session = URLSession(configuration:configuration)
    defer { session.finishTasksAndInvalidate() }
    let (tokens, response) = try await session.data(for:request)
    let json = try JSONSerialization.jsonObject(with:tokens) as? [String:Any]
    guard (response as? HTTPURLResponse)?.statusCode == 200, let access = json?["access_token"] as? String else {
      let code = json?["error"] as? String ?? ""
      if action == "restore", ["invalid_grant", "invalid_client", "unauthorized_client"].contains(code) {
        try clear()
        return nil
      }
      let message: String
      switch code {
      case "invalid_client": message = "Google rejected the desktop OAuth client. Check that GOOGLE_DESKTOP_CLIENT_ID and google-desktop.json belong to the same Desktop app client."
      case "unauthorized_client": message = "Google rejected this OAuth client. Check that it is configured as a Desktop app and allows the requested Drive app-data scope."
      case "redirect_uri_mismatch": message = "Google rejected the local sign-in callback. Use a Desktop app OAuth client that supports the loopback redirect."
      case "access_denied": message = "Google sign-in was cancelled or denied."
      case "invalid_scope": message = "Google rejected a requested permission. Check that the Desktop OAuth project allows Google Drive app-data access."
      case "server_error", "temporarily_unavailable": message = "Google sign-in is temporarily unavailable. Check your connection and try again."
      default: message = "Google could not authorize this login. Check the Desktop OAuth client setup and try again."
      }
      throw LoginError(message)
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
    if let callback {
      var check = URLRequest(url: URL(string:"https://omi-workspace-delta.vercel.app/mac")!)
      check.timeoutInterval = 2
      check.httpShouldHandleCookies = false
      let page = try? await session.data(for:check)
      let ready = page.map { String(decoding:$0.0,as:UTF8.self).contains("omi-desktop://return") } ?? false
      await callback.reply(true, website:ready)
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
