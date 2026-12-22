@echo off
reg delete "HKCU\Software\Google\Chrome\NativeMessagingHosts\com.mistickerstudio.descargador" /f
reg delete "HKCU\Software\Microsoft\Edge\NativeMessagingHosts\com.mistickerstudio.descargador" /f
echo Descargador desconectado de la extension.
pause
