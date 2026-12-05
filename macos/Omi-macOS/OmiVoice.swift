import AVFoundation
import Speech
import React

@objc(OmiVoice)
class OmiVoice: RCTEventEmitter {
  private let engine = AVAudioEngine()
  private var request: SFSpeechAudioBufferRecognitionRequest?
  private var task: SFSpeechRecognitionTask?
  private var hasListeners = false

  override static func requiresMainQueueSetup() -> Bool { true }
  override func supportedEvents() -> [String]! { ["OmiVoiceTranscript", "OmiVoiceError"] }
  override func startObserving() { hasListeners = true }
  override func stopObserving() { hasListeners = false }

  @objc(start:rejecter:)
  func start(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    SFSpeechRecognizer.requestAuthorization { status in
      guard status == .authorized else { resolve(false); return }
      AVCaptureDevice.requestAccess(for: .audio) { granted in
        guard granted else { resolve(false); return }
        DispatchQueue.main.async { self.beginRecognition(resolve) }
      }
    }
  }

  private func beginRecognition(_ resolve: @escaping RCTPromiseResolveBlock) {
    guard let recognizer = SFSpeechRecognizer(), recognizer.isAvailable else { resolve(false); return }
    stopEngine()
    let audioRequest = SFSpeechAudioBufferRecognitionRequest()
    audioRequest.shouldReportPartialResults = true
    request = audioRequest
    let input = engine.inputNode
    input.installTap(onBus: 0, bufferSize: 1024, format: input.outputFormat(forBus: 0)) { buffer, _ in
      audioRequest.append(buffer)
    }
    engine.prepare()
    do {
      try engine.start()
      task = recognizer.recognitionTask(with: audioRequest) { [weak self] result, error in
        guard let self else { return }
        if let result {
          let transcript = result.bestTranscription.formattedString
          let isFinal = result.isFinal
          DispatchQueue.main.async {
            if self.hasListeners { self.sendEvent(withName: "OmiVoiceTranscript", body: ["text": transcript, "final": isFinal]) }
            if isFinal { self.stopEngine() }
          }
        } else if let error {
          let message = error.localizedDescription
          DispatchQueue.main.async {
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
  func stop(_ resolve: RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
    stopEngine()
    resolve(true)
  }

  private func stopEngine() {
    if engine.isRunning { engine.stop() }
    engine.inputNode.removeTap(onBus: 0)
    request?.endAudio()
    task?.cancel()
    request = nil
    task = nil
  }
}
