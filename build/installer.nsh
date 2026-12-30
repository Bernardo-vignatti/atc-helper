; Ao desinstalar de verdade, o app para de abrir com o Windows. Numa atualização, nada muda.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "ATC-Helper"
  ${endIf}
!macroend
