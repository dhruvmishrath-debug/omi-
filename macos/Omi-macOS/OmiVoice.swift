import AVFoundation
import Speech
import React

@objc(OmiVoice)
class OmiVoice: RCTEventEmitter {
  private let engine = AVAudioEngine()
  private var request: SFSpeechAudioBufferRecognitionRequest?
  private var task: SFSpeechRecognitionTask?
  private var hasListeners = false
  private var hasInputTap = false
  private var recognitionID = UUID()
  private var lastTranscript = ""
  private var finishing = false
  private var finishTimeout: DispatchWorkItem?

  override static func requiresMainQueueSetup() -> Bool { true }
  override func supportedEvents() -> [String]? { ["OmiVoiceTranscript", "OmiVoiceError"] }
  override func startObserving() { hasListeners = true }
  override func stopObserving() {
    hasListeners = false
    DispatchQueue.main.async { self.stopEngine() }
  }

  @objc(start:rejecter:)
  func start(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      self.stopEngine()
      let id = self.recognitionID
      switch SFSpeechRecognizer.authorizationStatus() {
      case .authorized: self.checkMicrophone(id: id, resolve: resolve)
      case .notDetermined:
        SFSpeechRecognizer.requestAuthorization { status in
          DispatchQueue.main.async {
            guard self.recognitionID == id, status == .authorized else { resolve(false); return }
            self.checkMicrophone(id: id, resolve: resolve)
          }
        }
      default: resolve(false)
      }
    }
  }

  private func checkMicrophone(id: UUID, resolve: @escaping RCTPromiseResolveBlock) {
    switch AVCaptureDevice.authorizationStatus(for: .audio) {
    case .authorized: beginRecognition(id: id, resolve: resolve)
    case .notDetermined:
      AVCaptureDevice.requestAccess(for: .audio) { granted in
        DispatchQueue.main.async {
          guard self.recognitionID == id, granted else { resolve(false); return }
          self.beginRecognition(id: id, resolve: resolve)
        }
      }
    default: resolve(false)
    }
  }

  private func beginRecognition(id: UUID, resolve: RCTPromiseResolveBlock) {
    let hindi = UserDefaults.standard.string(forKey: "omi.speechLocale") == "hi-IN"
    let chosen = hindi ? SFSpeechRecognizer(locale: Locale(identifier: "hi-IN")) : SFSpeechRecognizer()
    guard let recognizer = chosen, recognizer.isAvailable else { resolve(false); return }
    let audioRequest = SFSpeechAudioBufferRecognitionRequest()
    audioRequest.shouldReportPartialResults = true
    audioRequest.taskHint = .dictation
    audioRequest.contextualStrings = hindi ? ["ओमी", "खोलो", "खोजो", "फ़ोल्डर", "सफ़ारी", "क्रोम"] : ["Omi"]
    request = audioRequest
    let input = engine.inputNode
    let format = input.outputFormat(forBus: 0)
    guard format.sampleRate > 0, format.channelCount > 0 else {
      stopEngine()
      resolve(false)
      return
    }
    input.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in
      audioRequest.append(buffer)
    }
    hasInputTap = true
    engine.prepare()
    do {
      try engine.start()
      task = recognizer.recognitionTask(with: audioRequest) { [weak self] result, error in
        guard let self else { return }
        if let result {
          let transcript = result.bestTranscription.formattedString
          let isFinal = result.isFinal
          DispatchQueue.main.async {
            guard self.recognitionID == id else { return }
            if !transcript.isEmpty { self.lastTranscript = transcript }
            if isFinal { self.finishRecognition() }
            else if !self.finishing && self.hasListeners {
              self.sendEvent(withName: "OmiVoiceTranscript", body: ["text": transcript, "final": false])
            }
          }
        } else if let error {
          let message = error.localizedDescription
          DispatchQueue.main.async {
            guard self.recognitionID == id else { return }
            if self.finishing {
              self.finishRecognition()
              return
            }
            if self.hasListeners { self.sendEvent(withName: "OmiVoiceError", body: message) }
            self.stopEngine()
          }
        }
      }
      resolve(true)
    } catch {
      stopEngine()
      if hasListeners { sendEvent(withName: "OmiVoiceError", body: error.localizedDescription) }
      resolve(false)
    }
  }

  @objc(stop:rejecter:)
  func stop(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      // Stop audio immediately, including a release during the permission prompt.
      self.stopCapture()
      if self.task == nil {
        self.finishRecognition()
      } else if !self.finishing {
        self.finishing = true
        self.request?.endAudio()
        let id = self.recognitionID
        let timeout = DispatchWorkItem { [weak self] in
          guard let self, self.recognitionID == id else { return }
          self.finishRecognition()
        }
        self.finishTimeout = timeout
        DispatchQueue.main.asyncAfter(deadline: .now() + 1, execute: timeout)
      }
      resolve(true)
    }
  }

  private func stopCapture() {
    if engine.isRunning { engine.stop() }
    if hasInputTap {
      engine.inputNode.removeTap(onBus: 0)
      hasInputTap = false
    }
  }

  private func finishRecognition() {
    let text = lastTranscript
    stopEngine()
    if hasListeners { sendEvent(withName: "OmiVoiceTranscript", body: ["text": text, "final": true]) }
  }

  private func stopEngine() {
    recognitionID = UUID()
    finishTimeout?.cancel()
    finishTimeout = nil
    finishing = false
    lastTranscript = ""
    stopCapture()
    task?.cancel()
    request = nil
    task = nil
  }
}
