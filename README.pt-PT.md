<div align="center">

# p21 Track

**Dá uma segunda vida ao teu relógio TomTom GPS.**
Sincroniza, guarda e analisa as tuas corridas e voltas de bicicleta, depois do fim do TomTom Sports.

[![Licença: MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-ff5a36.svg)](LICENSE)
![Node 22+](https://img.shields.io/badge/node-22%2B-2f6bff.svg)
![Docker / Podman](https://img.shields.io/badge/docker%20%7C%20podman-pronto-0fa596.svg)
![Só leitura](https://img.shields.io/badge/rel%C3%B3gio-s%C3%B3%20leitura-14161b.svg)

**Site:** [track.pinto21.online](https://track.pinto21.online)

[English](README.md) · Português (Portugal)

![Painel do p21 Track](docs/screenshots/dashboard.png)

</div>

---

## Índice

- [Sobre o projeto](#sobre-o-projeto)
- [Funcionalidades](#funcionalidades)
- [Capturas de ecrã](#capturas-de-ecrã)
- [Relógios e browsers suportados](#relógios-e-browsers-suportados)
- [Início rápido](#início-rápido)
- [Instalação](#instalação)
  - [Opção A: Docker](#opção-a-docker)
  - [Opção B: Podman](#opção-b-podman)
  - [Opção C: Node.js, sem container](#opção-c-nodejs-sem-container)
  - [Opção D: Um só ficheiro, sem servidor](#opção-d-um-só-ficheiro-sem-servidor)
- [Primeira sincronização](#primeira-sincronização)
- [Configuração](#configuração)
- [Mapas](#mapas)
- [Correr noutra máquina (HTTPS)](#correr-noutra-máquina-https)
- [Atualizações e cópias de segurança](#atualizações-e-cópias-de-segurança)
- [Como funciona](#como-funciona)
- [API](#api)
- [Resolução de problemas](#resolução-de-problemas)
- [Contribuir](#contribuir)
- [Segurança e privacidade](#segurança-e-privacidade)
- [Créditos](#créditos)
- [Licença](#licença)

## Sobre o projeto

A TomTom deixou de fazer relógios de desporto e desligou a app e o site de desporto. Muitos relógios Runner e Multi-Sport continuam a funcionar na perfeição, mas deixou de haver uma forma oficial de tirar as atividades de lá.

O **p21 Track** resolve isso. Comunica com o relógio por USB diretamente no browser, copia as atividades e guarda-as numa pequena aplicação web alojada por ti, com painel, mapas e gráficos, inspirada no antigo site TomTom MySports.

É **só de leitura por princípio**: o p21 Track nunca apaga, altera nem formata nada no relógio. Os comandos que o poderiam fazer são bloqueados no código antes de chegarem ao dispositivo.

## Funcionalidades

**Sincronização**
- Sincronização por USB diretamente no Chrome ou no Edge (WebHID). Sem drivers nem aplicação instalada.
- Copia as atividades completas (`.ttbin`: percurso GPS, batimento cardíaco, voltas, calorias) e os resumos do histórico guardados no relógio.
- Nunca apaga as atividades do relógio, ao contrário do software original da TomTom.
- Cada relógio é identificado pelo número de série USB. Voltar a sincronizar só copia o que é novo.

**Análise**
- Painel por ano e desporto: distância total, tempo, atividades, calorias, distância por ano ou por mês.
- Recordes pessoais por desporto: maior distância, maior duração, melhor ritmo ou velocidade média.
- Lista de atividades com filtros por desporto e por ano.
- Página de cada atividade:
  - mapa com início, fim e **reprodução do percurso**;
  - **gráfico combinado de batimento cardíaco e ritmo (ou velocidade)**, com botões para mostrar cada um. Ao passar o rato pelo gráfico, o ponto correspondente aparece no mapa;
  - parciais por km (por 5 km no ciclismo) e voltas;
  - tempo em cada zona de frequência cardíaca (Sprint, Velocidade, Resistência, Queima de gordura, Leve);
  - exportação GPX e descarga do ficheiro `.ttbin` original.

**Plataforma**
- Inglês e português de Portugal.
- Vários relógios no mesmo servidor, cada um com o seu perfil.
- Um único ficheiro SQLite para todos os dados. Sem dependências externas: Node 22 com o `node:sqlite` embutido.
- Corre com Docker, Podman, Node.js simples ou como um único ficheiro HTML sem servidor.
- Password opcional para o site todo.
- Mapas do OpenStreetMap sem chave de API, ou de qualquer fornecedor que configures.

## Capturas de ecrã

| Atividades | Detalhe de uma atividade |
| --- | --- |
| ![Lista de atividades](docs/screenshots/activities.png) | ![Atividade com mapa e gráfico](docs/screenshots/activity.png) |

*As capturas usam os dados de exemplo incluídos na app. Na app, o mapa mostra as ruas reais.*

## Relógios e browsers suportados

| Relógio | ID de produto USB | Estado |
| --- | --- | --- |
| TomTom Runner, Multi-Sport, Runner Cardio, Multi-Sport Cardio | `0x7474` | Testado |
| TomTom Spark, Runner 2, Runner 3, Adventurer | `0x7475` / `0x7477` | Mesmo protocolo, ainda não testado |

Para ver o teu modelo no macOS: `system_profiler SPUSBHostDataType | grep -A 10 -i tomtom`. No Linux: `lsusb | grep 1390`.

| Browser | Sincronizar | Ver |
| --- | --- | --- |
| Google Chrome, Microsoft Edge (computador) | Sim | Sim |
| Firefox, Safari | Não (sem WebHID) | Sim |
| Browsers de telemóvel | Não | Sim |

## Início rápido

```bash
git clone https://github.com/npinto21/P21-Track.git p21-track
cd p21-track
docker compose up -d --build
```

Abre **http://localhost:8080** no Chrome ou no Edge, liga o relógio e carrega em **Sincronizar relógio**.

## Instalação

### Requisitos

- Um destes: Docker com Docker Compose, Podman 4+ ou Node.js 22.13+.
- Google Chrome ou Microsoft Edge no computador onde ligas o relógio.
- O suporte ou cabo USB do relógio.

### Opção A: Docker

1. **Obtém o código.**
   ```bash
   git clone https://github.com/npinto21/P21-Track.git p21-track
   cd p21-track
   ```
2. **(Opcional) Cria o ficheiro de configuração.** Só é preciso para definir uma password ou outro fornecedor de mapas.
   ```bash
   cp .env.example .env
   ```
3. **Constrói e arranca.**
   ```bash
   docker compose up -d --build
   ```
4. **Abre** http://localhost:8080 no Chrome ou no Edge.

Os dados ficam em `./data/p21-track.db`. Registos: `docker compose logs -f`.

### Opção B: Podman

A imagem corre com o utilizador sem privilégios `node` (uid 1000). Com o Podman sem root, acrescenta `:U` ao volume para o container conseguir escrever na pasta de dados, e `:Z` em sistemas com SELinux (Fedora, RHEL). No macOS, arranca primeiro a máquina virtual do Podman com `podman machine start`.

**Com `podman run`:**

1. Obtém o código (passo 1 acima) e, se quiseres, cria o `.env`.
2. Constrói a imagem.
   ```bash
   podman build -t p21-track .
   ```
3. Arranca o container.
   ```bash
   mkdir -p data
   podman run -d --name p21-track \
     -p 8080:8080 \
     -v "$(pwd)/data:/data:Z,U" \
     --env-file .env \
     --restart unless-stopped \
     p21-track
   ```
   Se não tiveres ficheiro `.env`, tira a linha `--env-file .env`.
4. Abre http://localhost:8080.

Comandos úteis:

```bash
podman logs -f p21-track        # registos
podman restart p21-track        # reiniciar
podman rm -f p21-track          # remover o container (os dados ficam em ./data)
```

**Com `podman compose`** (Podman 4.7+ ou `podman-compose`): no `docker-compose.yml`, muda a linha do volume para `- ./data:/data:Z,U` e corre `podman compose up -d --build`. O Docker não aceita a opção `U`, por isso mantém a linha original (`./data:/data`) se usares Docker.

**Arrancar com o sistema via systemd (Linux, Quadlet).** Depois de construíres a imagem, cria `~/.config/containers/systemd/p21-track.container`:

```ini
[Unit]
Description=p21 Track

[Container]
Image=localhost/p21-track:latest
ContainerName=p21-track
PublishPort=8080:8080
Volume=%h/p21-track/data:/data:Z,U
EnvironmentFile=%h/p21-track/.env

[Service]
Restart=always

[Install]
WantedBy=default.target
```

Muda `%h/p21-track` para a pasta onde clonaste o projeto. Depois:

```bash
systemctl --user daemon-reload
systemctl --user start p21-track
loginctl enable-linger "$USER"   # continua a correr depois de saíres da sessão
```

### Opção C: Node.js, sem container

```bash
node --version    # tem de ser 22.13 ou mais recente
npm start         # http://localhost:8080
```

Não é preciso `npm install`. A configuração usa as mesmas variáveis de ambiente, por exemplo `APP_PASSWORD=segredo npm start`. Os dados ficam em `./data`.

### Opção D: Um só ficheiro, sem servidor

Abre `public/index.html` diretamente no Chrome ou no Edge. Tudo funciona, mas os dados ficam só nesse browser (IndexedDB) e não passam para outros dispositivos. Este modo serve para experimentar rapidamente.

## Primeira sincronização

1. **Liga o relógio** no suporte USB. Fecha qualquer software antigo da TomTom (MySports Connect / TomTom Sports Connect) para não ficar com o dispositivo ocupado.
2. **Carrega em Sincronizar relógio.** O Chrome mostra uma lista de dispositivos: escolhe **TomTom GPS Watch** e carrega em **Ligar**.
3. **Identifica o relógio (só da primeira vez).** O p21 Track pede o número de série, que serve de chave ao perfil do relógio. Carrega em **Ler número de série (USB)** e volta a escolher o relógio. Se não funcionar, escreve o número de série que aparece no relatório USB do sistema.
4. **Espera pela cópia.** O painel mostra cada passo e o progresso. Os resumos do histórico demoram segundos; cada atividade completa demora alguns segundos por cada 100 KB.
5. **Pronto.** O painel confirma quantas atividades foram guardadas e que nada foi apagado do relógio.

Depois define a tua **frequência cardíaca máxima** nas **Definições**, para as zonas de frequência cardíaca ficarem bem calculadas (por omissão usa 190 bpm).

> **Porque é que as atividades antigas aparecem como "Só resumo"?** A app original da TomTom apagava as atividades completas do relógio depois de sincronizar. Só restam os resumos do histórico (data, tempo, distância, calorias). As atividades que gravares daqui para a frente são copiadas por inteiro.

## Configuração

Todas as definições são variáveis de ambiente. Com Docker ou Podman, coloca-as num ficheiro `.env` ao lado do `docker-compose.yml`:

```bash
cp .env.example .env
```

| Variável | Por omissão | Descrição |
| --- | --- | --- |
| `APP_PASSWORD` | *(vazia)* | Protege o site todo com uma password (HTTP Basic, qualquer nome de utilizador). |
| `MAP_TILE_URL` | OpenStreetMap | Modelo do endereço dos mosaicos. `{z}` `{x}` `{y}` são as coordenadas e `{key}` é substituído pela `MAP_API_KEY`. |
| `MAP_TILE_URL_DARK` | *(vazia)* | Endereço dos mosaicos para o modo escuro. Sem ele, o mapa claro é escurecido com um filtro. |
| `MAP_API_KEY` | *(vazia)* | Chave de API do fornecedor de mapas, se for precisa. Fica no servidor e nunca é enviada ao browser. |
| `MAP_ATTRIBUTION` | `© OpenStreetMap contributors` | Crédito mostrado no mapa. A maioria dos fornecedores exige-o. |
| `MAP_MAX_ZOOM` | `19` | Zoom máximo do mapa. |
| `PORT` | `8080` | Porta HTTP dentro do container. |
| `DATA_DIR` | `/data` | Pasta da base de dados SQLite. |

O `.env` está no `.gitignore` e no `.dockerignore`, por isso nunca vai para o GitHub nem para dentro da imagem. Nenhuma definição é guardada na base de dados.

Depois de alterares o `.env`, reinicia: `docker compose up -d` ou `podman compose up -d` (com `podman run`, remove e volta a criar o container).

## Mapas

**Não é preciso configurar nada.** Por omissão, o p21 Track usa os mosaicos normais do OpenStreetMap, sem chave de API. Chegam para uso pessoal, segundo as [regras de utilização do OpenStreetMap](https://operations.osmfoundation.org/policies/tiles/).

Para usar outro fornecedor, define as variáveis no `.env`.

**MapTiler** (chave gratuita em maptiler.com):

```env
MAP_TILE_URL=https://api.maptiler.com/maps/streets-v2/256/{z}/{x}/{y}.png?key={key}
MAP_TILE_URL_DARK=https://api.maptiler.com/maps/streets-v2-dark/256/{z}/{x}/{y}.png?key={key}
MAP_API_KEY=a-tua-chave-maptiler
MAP_ATTRIBUTION=© MapTiler © OpenStreetMap contributors
```

**Stadia Maps** (chave em stadiamaps.com):

```env
MAP_TILE_URL=https://tiles.stadiamaps.com/tiles/alidade_smooth/{z}/{x}/{y}.png?api_key={key}
MAP_TILE_URL_DARK=https://tiles.stadiamaps.com/tiles/alidade_smooth_dark/{z}/{x}/{y}.png?api_key={key}
MAP_API_KEY=a-tua-chave-stadia
MAP_ATTRIBUTION=© Stadia Maps © OpenMapTiles © OpenStreetMap contributors
```

**A chave fica no servidor.** Quando o `MAP_TILE_URL` tem `{key}`, o browser pede os mosaicos ao p21 Track em `/api/tiles/...` e é o servidor que os vai buscar ao fornecedor, junta a chave e guarda uma pequena cache em memória. A chave nunca aparece na página, no `/api/config` nem nos pedidos de rede do browser.

Quem conseguir abrir o site pode, mesmo assim, usar o proxy e gastar a quota da tua chave. Se o servidor for acessível de fora da tua rede, define a `APP_PASSWORD`. Também convém definir um limite de utilização no painel do fornecedor.

Os endereços sem `{key}`, como o do OpenStreetMap por omissão, são carregados diretamente pelo browser.

Para ver as definições em uso, abre http://localhost:8080/api/config.

## Correr noutra máquina (HTTPS)

Os browsers só permitem acesso USB em páginas **`https://`** ou em **`localhost`**. No teu computador, `http://localhost:8080` funciona sem mais nada.

Se o p21 Track correr noutra máquina (um servidor em casa ou um NAS), escolhe uma destas opções:

- **Proxy reverso com HTTPS** (Caddy, Traefik, nginx com certificado). Exemplo de `Caddyfile`:
  ```
  track.exemplo.pt {
      reverse_proxy localhost:8080
  }
  ```
- **Túnel SSH**, que faz o servidor aparecer como `localhost`:
  ```bash
  ssh -L 8080:localhost:8080 utilizador@o-teu-servidor
  ```
  Depois abre http://localhost:8080 no teu computador.

O relógio liga-se sempre ao computador onde está o browser, não ao servidor.

## Atualizações e cópias de segurança

**Atualizar:**

```bash
git pull
docker compose up -d --build      # ou: podman compose up -d --build
```

Os dados em `./data` mantêm-se entre atualizações.

**Cópia de segurança:** copia `data/p21-track.db`. Para uma cópia consistente com a app a correr:

```bash
sqlite3 data/p21-track.db ".backup data/p21-track-backup.db"
```

**Repor:** para o container, substitui `data/p21-track.db` e volta a arrancá-lo.

## Como funciona

```
 Relógio ──USB──▶ Browser (Chrome / Edge)          Servidor (Docker / Podman / Node)
                  ├─ core.js   protocolo WebHID,   ├─ server.js   HTTP + API JSON
                  │            leitura de .ttbin   └─ SQLite      data/p21-track.db
                  ├─ store.js  API do servidor ou IndexedDB
                  └─ app.js    painel, mapas, gráficos
```

- **É o browser que trata do USB.** O `public/core.js` implementa o protocolo do relógio sobre WebHID: listar ficheiros, abrir para leitura, ler em blocos de 50 bytes, fechar. Depois descodifica os ficheiros de atividade `.ttbin` e os ficheiros de histórico.
- **Só leitura por princípio.** O `core.js` tem uma lista de comandos de leitura permitidos. Escrever (`0x02`, `0x04`), apagar (`0x03`), formatar (`0x0e`) e reiniciar (`0x10`, `0x1d`) são recusados antes de se enviar seja o que for.
- **O número de série é a chave de cada perfil.** O WebHID não o fornece, por isso é lido uma vez por WebUSB (ou escrito à mão) e fica memorizado.
- **O servidor guarda, o browser mostra.** As atividades descodificadas e o `.ttbin` original vão para o servidor e ficam guardados em SQLite. As atividades já existentes nunca são substituídas.

| Caminho | Função |
| --- | --- |
| `server.js` | Servidor HTTP, API JSON, esquema SQLite, ficheiros estáticos |
| `public/core.js` | Protocolo USB (só leitura), leitura de `.ttbin` e do histórico, exportação GPX |
| `public/store.js` | Armazenamento: API do servidor (`ServerStore`) ou IndexedDB do browser (`LocalStore`) |
| `public/app.js` | Interface: painel, atividades, página da atividade, definições, créditos |
| `public/i18n.js` | Textos em inglês e português |
| `public/styles.css` | Estilos |

## API

Todos os pedidos devolvem JSON. Com a `APP_PASSWORD` definida, exigem autenticação HTTP Basic.

| Método | Caminho | Descrição |
| --- | --- | --- |
| `GET` | `/api/health` | Nome da app, versão e armazenamento |
| `GET` | `/api/config` | Definições do mapa (sem a chave de API) |
| `GET` | `/api/tiles/:style/:z/:x/:y` | Mosaico do mapa através do servidor, só quando o `MAP_TILE_URL` usa `{key}` (`style` é `light` ou `dark`) |
| `GET` | `/api/profiles` | Relógios, com o número de atividades |
| `PUT` | `/api/profiles/:serial` | Criar ou atualizar o perfil de um relógio (`name`, `maxHr`, …) |
| `GET` | `/api/profiles/:serial/activities` | Lista de atividades, sem os dados do percurso |
| `POST` | `/api/profiles/:serial/activities` | Acrescentar atividades (`{ "activities": [...] }`). Os ids já existentes são ignorados |
| `GET` | `/api/activities/:id` | Atividade completa: pontos GPS, batimento, voltas |
| `GET` | `/api/activities/:id/ttbin` | Ficheiro `.ttbin` original |

## Resolução de problemas

| Problema | O que fazer |
| --- | --- |
| **Sincronizar relógio** está desativado ou diz que o browser não é suportado | Usa o Chrome ou o Edge num computador. Abre o site como `http://localhost:8080` ou por `https://`. |
| O relógio não aparece na lista do Chrome | Volta a encaixar o relógio no suporte e experimenta outra porta USB. Fecha o MySports Connect / TomTom Sports Connect se estiver aberto. |
| "O relógio não respondeu" | Desliga o relógio, volta a ligá-lo e sincroniza outra vez. |
| Linux: o relógio aparece na lista mas não abre | Dá acesso ao dispositivo ao teu utilizador com uma regra udev, por exemplo `/etc/udev/rules.d/99-tomtom.rules` com `SUBSYSTEM=="hidraw", ATTRS{idVendor}=="1390", MODE="0660", TAG+="uaccess"`. Depois corre `sudo udevadm control --reload` e volta a ligar o relógio. |
| "Ler número de série" não funciona | Escreve o número de série à mão. macOS: `system_profiler SPUSBHostDataType`. Linux: `lsusb -v -d 1390:`. |
| O mapa só mostra o percurso, sem ruas | Os mosaicos não carregam. Verifica a ligação à internet e o `/api/config`. Se definiste um fornecedor, verifica a chave e as restrições de domínio. |
| Podman: `permission denied` em `/data` | Acrescenta `:U` (e `:Z` com SELinux) ao volume, como na [Opção B](#opção-b-podman). |
| As atividades antigas aparecem como "Só resumo" | É normal. Vê [Primeira sincronização](#primeira-sincronização). |

## Contribuir

As contribuições são bem-vindas, sobretudo relatos de quem tem relógios **Spark, Runner 2/3 e Adventurer**.

1. Abre uma issue a descrever o problema ou a ideia. Para problemas com o relógio, indica o modelo, o ID de produto USB e a versão do firmware (aparece nas **Definições**).
2. Faz fork do repositório e cria um ramo: `git checkout -b a-minha-alteracao`. Depois ativa o hook de segurança com `git config core.hooksPath .githooks`. Bloqueia commits com bases de dados, ficheiros `.ttbin`/`.gpx`, `.env`, chaves ou valores que pareçam segredos. O `.gitignore` já deixa estes ficheiros de fora.
3. Mantém o projeto sem dependências: sem passo de build e sem pacotes npm.
4. Mantém o relógio **só de leitura**. Pull requests que enviem comandos para escrever, apagar ou formatar não serão aceites.
5. Verifica o JavaScript (`node --check server.js public/*.js`) e testa no Chrome.
6. Abre um pull request a explicar o que mudou e porquê.

## Segurança e privacidade

- Os teus dados ficam no teu servidor (ou no teu browser, no modo de um só ficheiro). Nada é enviado a terceiros, à exceção dos pedidos dos mosaicos do mapa.
- O batimento cardíaco e a localização são dados pessoais. Se o servidor for acessível de fora da tua rede, define a `APP_PASSWORD` e usa HTTPS.
- Os perfis são uma conveniência, não um controlo de acesso. Quem conseguir abrir o site vê todos os relógios que lá estão.
- Para comunicar um problema de segurança, abre um aviso de segurança privado no GitHub em vez de uma issue pública.

## Créditos

- [**ttwatch**](https://github.com/ryanbinns/ttwatch), de Ryan Binns (MIT). O protocolo USB e o formato `.ttbin` seguem o trabalho deste projeto.
- [**Leaflet**](https://leafletjs.com) (BSD-2-Clause) para os mapas.
- Dados dos mapas © contribuidores do [OpenStreetMap](https://www.openstreetmap.org/copyright), ou do fornecedor definido em `MAP_ATTRIBUTION`.
- Tipo de letra [**Barlow**](https://fonts.google.com/specimen/Barlow), de Jeremy Tribby (SIL Open Font License).

### Assistência de IA

O p21 Track foi desenvolvido com a assistência do [Claude Code](https://claude.com/claude-code), a ferramenta de programação com IA da Anthropic. O autor orientou o trabalho, reviu e testou o código e é o responsável pelo resultado.

**Aviso:** partes do código e da documentação foram geradas com IA e podem ter erros. O software é fornecido tal como está, sem garantias (ver [Licença](#licença)). A Anthropic não tem qualquer ligação a este projeto, nem o aprova ou apoia.

## Licença

[MIT](LICENSE) © 2026 pinto21.

**Aviso:** TomTom é uma marca da TomTom N.V. O p21 Track é um projeto independente, sem qualquer ligação, aprovação ou apoio da TomTom. É fornecido tal como está, sem garantias.
