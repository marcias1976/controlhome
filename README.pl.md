# Controlhome

Dashboard dla **Home Assistanta**, który buduje się sam z Twoich obszarów: każdy obszar to pokój, a jego światła,
przełączniki, czujniki, rolety, termostaty, odtwarzacze i kamery to kafelki, które można przeciągać, rozciągać
i dowolnie stylować. Działa jako **integracja Home Assistanta** (pozycja w pasku bocznym) albo jako osobny
**kontener Docker**.

[English → README.md](README.md)

![Pokój na komputerze](docs/img/room.png)

## Co potrafi

- **Pokoje z obszarów HA** – bez ręcznej konfiguracji; kreator pierwszego uruchomienia pomaga wybrać pokoje i wygląd.
- **Karty świateł** z grafiką i poświatą w kolorze światła, koło kolorów z presetami, jasność / temperatura, efekty.
- **Widżety**: termostat, roleta, odtwarzacz, kamera (podgląd i obraz na żywo), czujniki, obecność, sceny HA.
- **Sceny pokoju** – zapamiętaj stan urządzeń, włącz jednym kliknięciem, drugim wróć do stanu sprzed sceny.
- **Piloty** – własne układy przycisków (Apple TV / Android TV / odtwarzacz albo dowolna usługa HA).
- **Tryb edycji** – przeciąganie i zmiana rozmiaru kafelków na siatce, separatory, ukrywanie, dodawanie dowolnych encji.
- **Pasek pokoi w dowolnym miejscu** – w nagłówku albo jako dock z lewej, prawej, na górze lub na dole.
- **Motywy** – gotowe i własne kolory, czcionki, zaokrąglenia, tapeta z rozmyciem; eksport i import wyglądu do pliku.
- **Timery „wyłącz za”** dla światła lub całego pokoju, **komunikaty głosowe** na głośnik w pokoju, **pogoda** z HA.
- **Układ na telefon** z paskiem na dole; można zainstalować jako aplikację (PWA).
- Polski i angielski (wg języka przeglądarki).
- Bez chmury i zewnętrznych połączeń: aplikacja rozmawia tylko z Twoim Home Assistantem.

Ustawienia zapisują się w profilu użytkownika Home Assistanta, więc są takie same na każdym urządzeniu.
Controlhome niczego nie zmienia w samym Home Assistancie.

## Instalacja

### Sposób 1 – integracja Home Assistanta (zalecany)

Integracja podaje aplikację z Home Assistanta i dodaje pozycję **Controlhome** w pasku bocznym.
Logowanie jest wspólne z Home Assistantem.

**Z Marketplace (Home Assistant 2026.11 i nowszy)**

1. *Ustawienia → Marketplace → Dodaj z linku* i wpisz `https://github.com/marcias1976/controlhome`
   (Home Assistant może najpierw poprosić o połączenie z kontem GitHub).
2. Zainstaluj **Controlhome**.
3. Uruchom ponownie Home Assistanta.
4. *Ustawienia → Urządzenia i usługi → Dodaj integrację →* **Controlhome**.

**Przez HACS (Home Assistant starszy niż 2026.11)**

1. HACS → ⋮ → *Niestandardowe repozytoria* → dodaj `https://github.com/marcias1976/controlhome`, typ *Integracja*.
2. Pobierz **Controlhome**, uruchom ponownie Home Assistanta i dodaj integrację jak wyżej.

**Ręcznie**

1. Pobierz `controlhome.zip` z [najnowszego wydania](https://github.com/marcias1976/controlhome/releases/latest).
2. Rozpakuj do `config/custom_components/controlhome/` (plik `manifest.json` ma leżeć bezpośrednio w tym katalogu).
3. Uruchom ponownie Home Assistanta i dodaj integrację **Controlhome** jak wyżej.

Wymaga Home Assistanta 2024.7 lub nowszego.

### Sposób 2 – Docker

Kontener podaje tylko pliki; z Home Assistantem łączy się bezpośrednio przeglądarka.

```bash
docker run -d --name controlhome --restart unless-stopped -p 8092:80 ghcr.io/marcias1976/controlhome:latest
```

albo Compose:

```yaml
services:
  controlhome:
    image: ghcr.io/marcias1976/controlhome:latest
    container_name: controlhome
    restart: unless-stopped
    ports:
      - "8092:80"
```

Otwórz `http://<adres-serwera>:8092`, wpisz adres Home Assistanta i zaloguj się (strona logowania HA
albo token długoterminowy). Obrazy są dla `amd64` i `arm64`.

Warto wiedzieć:

- Jeśli otwierasz Controlhome przez **https**, Home Assistant też musi być dostępny przez https.
- **Timery „wyłącz za”** wymagają integracji (daje usługę `controlhome.off_timer`). Można zainstalować ją tylko
  po to i dalej korzystać z wersji w Dockerze.

### Sposób 3 – budowa ze źródeł

```bash
git clone https://github.com/marcias1976/controlhome && cd controlhome
npm ci
npm run build              # gotowa strona w dist/
docker compose up -d       # nginx podaje ./dist na porcie 8092
```

## Aktualizacja

- **Marketplace / HACS**: aktualizacja jak zwykle, potem restart Home Assistanta.
- **Docker**: `docker pull ghcr.io/marcias1976/controlhome:latest` i odtworzenie kontenera.

## Kopia ustawień

*Ustawienia ☰ → Pokoje → Konfiguracja*: pobranie kopii do pliku, wczytanie kopii, start od zera.
W profilu użytkownika HA aplikacja używa kluczy `controlhome2` (konfiguracja) i `controlhome2_bg` (tapeta).

## Licencja

[MIT](LICENSE). Dołączone zasoby mają własne licencje: Material Design Icons (Apache 2.0),
czcionki Inter, Fira Sans, Nunito (SIL OFL). Projekt niezależny, niezwiązany z Home Assistantem.
