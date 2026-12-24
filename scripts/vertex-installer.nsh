; Electron Builder runs this after extracting the x64 archive and before
; creating shortcuts or honoring --force-run. Only expose a complete install.
!macro customFiles_x64
  ClearErrors
  Rename "$INSTDIR\${APP_EXECUTABLE_FILENAME}.pending" "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
  IfErrors 0 +3
    SetErrorLevel 1
    Abort "Could not finish installing ${PRODUCT_NAME}."
!macroend
