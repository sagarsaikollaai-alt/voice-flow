; On a real uninstall (not an update) also remove the downloaded models. The user's dictionary and history stay.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    RMDir /r "$PROFILE\.voiceflow\models"
    RMDir /r "$PROFILE\.voiceflow\electron"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Voice Flow"
  ${endIf}
!macroend
