; The installer's own pages and texts. Everything else is electron-builder's template.

!ifndef BUILD_UNINSTALLER
  !define MUI_WELCOMEPAGE_TITLE "$(welcomeTitle)"
  !define MUI_WELCOMEPAGE_TEXT "$(welcomeText)"
  !define MUI_FINISHPAGE_TITLE "$(finishTitle)"
  !define MUI_FINISHPAGE_TEXT "$(finishText)"
  !define MUI_FINISHPAGE_TEXT_LARGE
  !define MUI_FINISHPAGE_RUN_TEXT "$(finishRun)"
  !define MUI_FINISHPAGE_LINK "$(finishLink)"
  !define MUI_FINISHPAGE_LINK_LOCATION "https://github.com/Bernardo-vignatti/atc-helper#readme"
  !define MUI_FINISHPAGE_LINK_COLOR 1F7A63
!endif

!macro customHeader
  !ifndef BUILD_UNINSTALLER
    LangString welcomeTitle 1033 "Your IVAO session, in order"
    LangString welcomeTitle 1046 "Sua sessão na IVAO, em ordem"
    LangString welcomeText 1033 "This installs ATC-Helper ${VERSION}, for your user only. No administrator rights needed.$\r$\n$\r$\nIt sets up the position, checks the connection and shows arrivals, departures and alerts next to Aurora.$\r$\n$\r$\nYou need IVAO Aurora to control. To try it first, use the training mode."
    LangString welcomeText 1046 "Aqui você instala o ATC-Helper ${VERSION}, só para o seu usuário e sem precisar de administrador.$\r$\n$\r$\nEle prepara a posição, confere a conexão e mostra chegadas, saídas e avisos ao lado do Aurora.$\r$\n$\r$\nPara controlar, você precisa do IVAO Aurora. Para conhecer antes, use o modo treino."
    LangString finishTitle 1033 "Ready to control"
    LangString finishTitle 1046 "Tudo pronto para controlar"
    LangString finishText 1033 "One last step, done only once in Aurora:$\r$\n$\r$\n1. Press F7 and open the Other tab.$\r$\n2. Set 3rd Party Software Access to YES.$\r$\n$\r$\nFrom now on ATC-Helper updates by itself, never during a session."
    LangString finishText 1046 "Falta um passo, feito uma única vez no Aurora:$\r$\n$\r$\n1. Aperte F7 e abra a aba Other.$\r$\n2. Deixe 3rd Party Software Access em YES.$\r$\n$\r$\nDaqui em diante o ATC-Helper se atualiza sozinho, nunca durante uma sessão."
    LangString finishRun 1033 "Open ATC-Helper now"
    LangString finishRun 1046 "Abrir o ATC-Helper agora"
    LangString finishLink 1033 "Read the guide on GitHub"
    LangString finishLink 1046 "Ler o guia no GitHub (em inglês)"
  !endif
!macroend

!macro customWelcomePage
  !insertmacro skipPageIfUpdated
  !insertmacro MUI_PAGE_WELCOME
!macroend

; Always for the current user, so there is nothing to ask.
!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

; A real uninstall also stops the app from starting with Windows. An update changes nothing.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "ATC-Helper"
  ${endIf}
!macroend
