//go:build windows

// Strongym para computador: abre o site Strongym numa janela própria (Microsoft Edge WebView2).
// Se o backend da Strongym estiver a correr neste computador (WampServer: Apache + PHP + MySQL),
// usa-o; caso contrário abre o site online.
package main

import (
	"net/http"
	"os"
	"path/filepath"
	"syscall"
	"time"
	"unsafe"

	webview2 "github.com/jchv/go-webview2"
	"golang.org/x/sys/windows"
)

const (
	onlineURL = "https://almeida394.github.io/stronggym/?app=desktop"
	localURL  = "http://127.0.0.1/stronggym/frontend/?app=desktop"
	// Responde 200 só com o Apache, o PHP e o MySQL ligados.
	healthURL = "http://127.0.0.1/stronggym/backend/api/index.php/health"
)

func localServerRunning() bool {
	// O primeiro pedido cria a base de dados, por isso precisa de alguns segundos.
	client := http.Client{Timeout: 6 * time.Second}
	resp, err := client.Get(healthURL)
	if err != nil {
		return false
	}
	resp.Body.Close()
	return resp.StatusCode == http.StatusOK
}

func messageBox(text, title string, flags uint32) {
	t, _ := syscall.UTF16PtrFromString(text)
	c, _ := syscall.UTF16PtrFromString(title)
	windows.MessageBox(0, t, c, flags)
}

func openInBrowser(url string) {
	u, _ := syscall.UTF16PtrFromString(url)
	op, _ := syscall.UTF16PtrFromString("open")
	windows.ShellExecute(0, op, u, nil, nil, windows.SW_SHOWNORMAL)
}

func main() {
	url := onlineURL
	if localServerRunning() {
		url = localURL
	}
	dataPath := filepath.Join(os.Getenv("APPDATA"), "StrongGym") // nome antigo de propósito: mantém os dados de quem já usa a app
	_ = os.MkdirAll(dataPath, 0o755)

	w := webview2.NewWithOptions(webview2.WebViewOptions{
		AutoFocus: true,
		DataPath:  dataPath,
		WindowOptions: webview2.WindowOptions{
			Title:  "Strongym",
			Width:  1280,
			Height: 820,
			IconId: 2,
			Center: true,
		},
	})
	if w == nil {
		messageBox("Para abrir a Strongym é preciso o Microsoft Edge WebView2 Runtime.\n\nVai abrir-se a página de download da Microsoft. Depois de o instalares, abre a Strongym outra vez.\n\nEnquanto isso, podes usar o site em "+onlineURL, "Strongym", windows.MB_OK|windows.MB_ICONINFORMATION)
		openInBrowser("https://developer.microsoft.com/microsoft-edge/webview2/")
		return
	}
	defer w.Destroy()
	w.SetSize(960, 620, webview2.HintMin)
	w.Navigate(url)
	w.Run()
}

var _ = unsafe.Sizeof(0)
