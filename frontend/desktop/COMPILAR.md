# App para computador (stronggym.exe)

Janela própria do Windows que abre a StrongGym, feita em Go com o WebView2 (o motor do Microsoft Edge, já incluído no Windows 10 e 11).

- Se o backend da StrongGym estiver ligado neste PC (WampServer com o projeto em `C:\wamp64\www\stronggym`), a app abre `http://127.0.0.1/stronggym/frontend/` e usa a base de dados MySQL `stronggym`.
- Caso contrário, abre o site online `https://almeida394.github.io/stronggym/`.
- Os dados da janela (sessão, idioma, tema) ficam em `%APPDATA%\StrongGym`.

O site descarrega o ficheiro em `frontend/download/stronggym.exe`. Depois de compilar, copia o `stronggym.exe` para essa pasta.

## Compilar no computador (opcional)

Precisa do [Go](https://go.dev/dl/) 1.21 ou superior. Nesta pasta:

```bash
go install github.com/akavel/rsrc@latest
rsrc -manifest app.manifest -ico stronggym.ico -arch amd64 -o rsrc_windows_amd64.syso
go mod tidy
go build -trimpath -ldflags "-H windowsgui -s -w" -o stronggym.exe .
```

Num Linux/Mac, antes do `go build`, define `GOOS=windows GOARCH=amd64 CGO_ENABLED=0`.

A app não tem assinatura digital, por isso o Windows SmartScreen pode avisar na primeira vez: **Mais informações → Executar mesmo assim**.
