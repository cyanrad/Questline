package platform

import "golang.org/x/sys/windows"

// ShowFatal tells the user why the app can't start. A windowed build has no console to print to.
func ShowFatal(title, message string) {
	t, errT := windows.UTF16PtrFromString(title)
	m, errM := windows.UTF16PtrFromString(message)
	if errT != nil || errM != nil {
		return
	}
	_, _ = windows.MessageBox(0, m, t, windows.MB_OK|windows.MB_ICONERROR|windows.MB_SETFOREGROUND)
}
