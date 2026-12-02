# Mobile agent

> Confidential — internal Aries documentation. Do not share outside the Aries team. See [LICENSE](../../LICENSE).

## Mobile Agent

### Android Agent (Kotlin)

```
mobile-agent/android/
├── app/
│   ├── src/main/
│   │   ├── java/com/aries/agent/
│   │   │   ├── AriesAgentApp.kt     # Application + notification
│   │   │   ├── MainActivity.kt      # Connect/disconnect UI
│   │   │   ├── DeviceService.kt     # Foreground service
│   │   │   ├── WebSocketClient.kt   # Backend communication
│   │   │   ├── ScreenCapture.kt     # Screenshot capture
│   │   │   └── CommandExecutor.kt   # Remote tap/swipe/type
│   │   └── AndroidManifest.xml
│   ├── build.gradle.kts
│   └── proguard-rules.pro
├── build.gradle.kts
└── settings.gradle.kts
```

### iOS Agent (Swift)

```
mobile-agent/ios/
├── AriesAgent/
│   ├── AriesAgentApp.swift          # SwiftUI app entry
│   ├── ContentView.swift            # Connection UI
│   ├── Services/
│   │   ├── DeviceManager.swift      # WebSocket + commands
│   │   ├── ScreenCapture.swift      # Screenshot capture
│   │   └── DeviceAPI.swift          # Backend registration
│   └── Models/
│       └── AgentModels.swift        # Data models
└── Package.swift
```

### Agent Features

| Feature | Android | iOS |
|---------|---------|-----|
| Register device | ADB serial | Device identifier |
| Screen capture | VirtualDisplay | UIGraphicsImageRenderer |
| Remote tap | AccessibilityService | Accessibility API |
| Remote swipe | AccessibilityService | Accessibility API |
| Type text | AccessibilityService | — |
| Status reporting | WebSocket | WebSocket |
| Background service | ForegroundService | Background session |
