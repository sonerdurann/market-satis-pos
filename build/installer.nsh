; MarketPOS — Custom NSIS Installer Macros
; Preserves local IndexedDB / Electron userData across upgrades and uninstalls.

!macro customHeader
  !system "echo Building MarketPOS Windows installer"
!macroend

!macro customInstall
  DetailPrint "MarketPOS kuruluyor — yerel veritabani korunur."
!macroend

!macro customUnInstall
  DetailPrint "MarketPOS kaldiriliyor — kullanici verileri (IndexedDB) korunur."
!macroend
