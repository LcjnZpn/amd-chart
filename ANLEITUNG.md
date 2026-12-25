# AMD Chart als Android-App

Dieses Projekt baut automatisch und kostenlos auf GitHub:

- **eine echte Android-App (APK)** zum Installieren auf dem Handy
- **eine Web-App**, die du über Chrome als App mit eigenem Symbol installieren kannst

Du brauchst einmalig ein kostenloses GitHub-Konto. Die Schritte 1 bis 4 gehen am besten am PC (ca. 10 Minuten).

## 1. GitHub-Konto anlegen

Auf <https://github.com/signup> kostenlos registrieren.

## 2. Neues Projekt (Repository) anlegen

1. Oben rechts auf **+** → **New repository**.
2. Name: `amd-chart`
3. **Public** auswählen (nötig für die kostenlose Web-App; im Projekt stehen keine Passwörter oder privaten Daten).
4. **Create repository** klicken.

## 3. Dateien hochladen

1. Die ZIP-Datei entpacken.
2. Im neuen Repository auf den Link **uploading an existing file** klicken.
3. **Alles** aus dem entpackten Ordner in das Fenster ziehen: die Ordner `.github`, `android`, `web` und diese Datei.
   - Der Ordner `.github` ist wichtig – ohne ihn wird nichts gebaut. Am Mac ist er versteckt: im Finder `Cmd + Shift + .` drücken.
4. Unten auf **Commit changes** klicken.

## 4. Web-App einschalten

**Settings** → links **Pages** → bei **Source** „**GitHub Actions**“ auswählen.

## 5. Warten, bis gebaut ist

Reiter **Actions** öffnen. Dort laufen zwei Abläufe:

- **Android-App bauen** (ca. 3–5 Minuten)
- **Web-App veröffentlichen**

Grüner Haken = fertig. Ist „Web-App veröffentlichen“ rot, weil Schritt 4 erst danach kam: den Ablauf öffnen und **Re-run all jobs** klicken.

Ist „Android-App bauen“ rot: den Ablauf öffnen, den roten Schritt aufklappen und einen Screenshot an Claude schicken.

## 6. App aufs Handy

**Android-App (APK):** Auf dem Handy im Browser öffnen (DEINNAME durch deinen GitHub-Namen ersetzen):

`https://github.com/DEINNAME/amd-chart/releases/download/app/AMD-Chart.apk`

Datei öffnen → wenn gefragt, **„Apps aus dieser Quelle zulassen“** für Chrome erlauben → **Installieren**.
Warnt Google Play Protect vor einer „unbekannten App“: **Trotzdem installieren** – die App kommt nur nicht aus dem Play Store.

**Oder Web-App:** `https://DEINNAME.github.io/amd-chart/` in Chrome öffnen → Menü **⋮** → **App installieren** bzw. **Zum Startbildschirm hinzufügen**.

## Börsen

Die App holt Kurse von 18 Märkten: **Binance, Bybit, OKX, Bitget, Gate, MEXC, KuCoin** (je Spot und Futures), **Coinbase, Kraken, HTX** (Spot) und **Bitunix** (Futures).

- Coinbase und Kraken handeln in **US-Dollar** statt USDT. Der Kurs ist praktisch gleich.
- Kraken und HTX liefern nur die letzten 720 bzw. 2000 Kerzen. Im 1-Minuten-Chart sind das bei Kraken nur 12 Stunden.
- **5s- und 10s-Chart:** Binance Spot lädt rund 1½ Stunden Verlauf. Bei den anderen Börsen baut die App die Kerzen aus den letzten Trades – der Verlauf ist anfangs kurz und wächst, solange der Chart offen ist. Bitunix bietet keine Sekunden-Daten.
- Viele Börsen (u. a. KuCoin, MEXC, Gate, HTX, Kraken) sperren den Abruf aus einer normalen Webseite. **In der Android-App** holt die App die Daten selbst ab, dort gehen alle Börsen. In der Web-App bzw. im Browser zeigt der Chart dann „Keine Verbindung … in der Android-App klappt es“.

## Chart bedienen

- **Ebenen** (unter dem Chart): öffnet die Liste aller Anzeigen zum Ein- und Ausschalten – AMD, Setups, POC, VRVP, **Verankerte Profile** (die Volumenprofile/VWAPs, die du mit „Profil verankern“ selbst gesetzt hast), Anker-Linien (VWAPs, Fibonacci) und Engulfing.
- **Labels an/aus:** blendet alle Beschriftungen im Chart aus (Setup-Entry/Stop/Ziel, Fibonacci-Werte, POC-/VWAP-Texte, Text an den Pfeilen). Linien und Preise an der Skala bleiben. Praktisch, wenn die Labels das VRVP verdecken.
- Rechts bzw. unten gibt es jetzt die Reiter **Signale · Spielgeld · Muster · Levels · Optionen** (auch am PC). Papiertrading, Favoriten-Scan und heiße Coins stehen unter **Spielgeld**.

- **Nach oben / unten verschieben:** im Chart nach oben oder unten wischen (am PC: mit gedrückter Maustaste ziehen). Der Chart bleibt dann an dieser Stelle stehen. **„↕ Zum Kurs“** links unten im Chart holt den aktuellen Kurs wieder in die Mitte.
- **Zoomen:** auf der Preisskala rechts nach oben/unten ziehen; doppelt tippen setzt zurück. Zwei Finger zoomen die Zeitachse.
- Die Seite selbst scrollst du außerhalb des Charts (oben bei der Coin-Auswahl oder unten bei den Knöpfen).
- **Liquidations-Heatmap:** daneben den Zeitraum wählen – **12H, 1D, 3D, 1W, 1M**. Für die Bookmap gibt es keine Auswahl, sie zeichnet live seit dem Öffnen auf.

## Favoriten-Scan und Hintergrund (Android-App)

- **Größe der Automatik-Trades:** Der Verlust am Stop **inklusive Gebühren** entspricht dem *Risiko pro Trade*. Der Hebel wird je Trade so gewählt, dass die Liquidation deutlich hinter dem Stop liegt (*Hebel maximal* ist nur die Obergrenze). Setups mit so engem Stop, dass die Gebühren über 25 % des Risikos fressen würden, werden übersprungen. Ist der Kurs zwischen Setup und Einstieg schon so weit Richtung Ziel gelaufen, dass die Chance kleiner als das Risiko wäre, wird der Trade übersprungen. Höchstens *Max. offene Auto-Trades* (Standard 3) laufen gleichzeitig. Über 2 % Risiko zeigt die App eine Warnung.
- **Zeitlimit:** Endet die Haltedauer, während das Handy schläft, wird der Trade nachträglich zum Kurs am Zeitlimit geschlossen; Kerzen danach zählen nicht mehr.
- **Coins mit vielen Nullen** (Kurs unter 0,01, z. B. PEPE, TOKEN): Die App streicht 3 Nullen und zeigt den Preis je 1000 Coins – z. B. PEPE 0,0000036279 als **PEPE1000 0,0036279**. Gilt im Chart, in der Kopfzeile (Zusatz „×1000“), auf Positionskarten und in Alarmen. TP/SL gibst du in derselben Einheit ein. Intern und bei OKX rechnet die App mit den echten Preisen.
- **Favoriten-Scan** (Reiter Spielgeld): Die App sucht auf **allen Favoriten** (☆) nach Setups, nach jeder geschlossenen Kerze. Unter **„Automatisch handeln“** wählst du, welche Stile laufen – auch mehrere gleichzeitig: Scalping (1m), Daytrade (15m), Swingtrade (4h). Standard: Daytrade und Swingtrade. Je Coin und Stil gibt es höchstens eine automatische Position; bei OKX Demo höchstens eine je Coin. Bei einem Setup gibt es einen Alarm und – wenn Papiertrading an ist – einen Spielgeld-Trade.
- **Im Hintergrund weiterlaufen** (Einstellungen Spielgeld & Alarm): Die App arbeitet dann weiter, auch wenn der Bildschirm aus ist, du sie wegwischst oder das Handy neu startest. Oben in den Benachrichtigungen steht „AMD Chart beobachtet den Markt“. Ausschalten über denselben Haken.
- Für zuverlässigen Betrieb einmal **„Akku-Optimierung für die App ausschalten“** tippen. Bei Samsung, Xiaomi & Co. zusätzlich in den Akku-Einstellungen die App auf „Nicht einschränken“ stellen.

## Auswertung, Export und heiße Coins

- **Auswertung** (Reiter unter dem Chart): Trefferquote, Ø R und Ergebnis nach Punktzahl, Grund im Setup, Long/Short, Ausgang, Uhrzeit, Coin und Quelle. Unter „Auffällig“ stehen Gruppen mit mind. 8 Trades, die deutlich besser oder schlechter laufen. Unter etwa 30 Trades ist vieles noch Zufall.
- **Trades exportieren** (unten in der Auswertung): speichert Trades, offene Positionen und Einstellungen als Datei – in der Android-App über das Teilen-Menü (WhatsApp, Mail, Drive …).
- **Heiße Coins** (Signale → Papiertrading): Unter den 40 meistgehandelten OKX-Perps (mind. 5 Mio. USDT Umsatz) nimmt die App die mit der stärksten 24-h-Bewegung (Anzahl einstellbar, Standard 5) und scannt sie wie Favoriten. Die Liste wird alle 20 Minuten erneuert.
- **Backtest** (für Entwickler): GitHub → Actions → „Backtest“ → Run workflow. Ergebnis im Branch `backtest-ergebnisse`.

## OKX Demo-Handel (Android-App)

1. In OKX auf **Demo Trading** wechseln → Personal Center → **Demo-API-Schlüssel erstellen**: Verwendung „API trading“, Rechte **Read + Trade** (kein Withdraw/Transfer), eigene Passphrase.
2. In der App: Reiter **Spielgeld** → Karte **OKX · Demo-Handel** → Schlüssel, Secret, Passphrase eingeben, Region **EU** → „Schlüssel verschlüsselt speichern“. Die Werte liegen verschlüsselt im Android-Schlüsselspeicher und werden nie angezeigt.
3. „Verbindung prüfen“ zeigt Kontostand, Kontomodus und Positionsmodus. Steht dort „Spot“, in OKX (Demo) den Kontomodus auf **Futures** stellen.
4. Unter dem Chart erscheint **Handeln mit: Spielgeld (App) | OKX Demo**. Mit „OKX Demo“ gehen Long/Short als Market-Order an OKX – TP/SL werden direkt bei OKX hinterlegt. OKX-Positionen stehen oben in der Liste (gestrichelt), Antippen öffnet den Chart, „Schließen“ schließt bei OKX.
5. Optional: **Setup-Trades an OKX Demo senden** – dann handeln Papiertrading, Favoriten-Scan und heiße Coins über das OKX-Demokonto (Größe nach Risiko vom OKX-Kontostand, eine Position je Coin).

- **Kontostand:** Über der Positionsliste stehen beide Konten – Spielgeld (App) und OKX Demo mit offenem Gewinn/Verlust und verfügbarem Guthaben.
- **Geschlossene OKX-Positionen** (TP, SL, Liquidation, von Hand – auch direkt in OKX) übernimmt die App in den Verlauf und die Auswertung (Filter „OKX Demo“) und meldet sie per Alarm, wenn „Alarm an“ ist. Übernommen wird ab dem Speichern des Schlüssels.

Diese Version kann **nur Demo** – jede Anfrage trägt fest die Demo-Kennung, echte Orders sind gesperrt.

## Eigene Trades (Spielgeld) – Ansicht wie auf einer Börse

Direkt unter dem Chart:

- **Long / Short:** Einsatz ($) und Hebel eingeben, optional Take-Profit und Stop-Loss – als Preis (z. B. `0,98`) oder in Prozent vom Einstieg (z. B. `2 %`). Die Order läuft zum aktuellen Kurs des offenen Charts.
- **Beliebig viele Trades gleichzeitig**, auch mehrere auf demselben Coin und auf verschiedenen Börsen.
- **Positionen:** Jede Karte zeigt PnL, ROE, Größe, Einstieg, aktuellen Kurs, Liquidationspreis, TP und SL. **Antippen öffnet den Chart** des Trades. Die Position im offenen Chart ist grün umrandet; Einstieg, TP, SL und Liquidation sind dort als Linien eingezeichnet.
- **Verlauf:** abgeschlossene Trades; Antippen öffnet ebenfalls den Chart.
- Trades auf anderen Coins prüft die App alle 10 Sekunden (TP, SL, Liquidation).

## Papiertrading und Alarm

Im Reiter **Signale** unter dem Setup-Scanner:

- **Papiertrading an:** Jedes neue Setup im offenen Chart wird mit Spielgeld gehandelt – mit Entry, Stop, Ziel, Gebühren und Hebel. Kontostand, Trefferquote und alle Trades werden gespeichert.
- **Alarm an:** Ton, Vibration und Benachrichtigung bei jedem neuen Setup und wenn ein Papier-Trade geschlossen wird. Beim ersten Mal fragt Android, ob die App Benachrichtigungen zeigen darf – **Zulassen**.
- **Im Hintergrund weiterlaufen** (unter „Einstellungen Spielgeld & Alarm“, nur in der Android-App): Die App läuft weiter, auch wenn der Bildschirm aus ist. Oben in der Leiste steht dann „AMD Chart beobachtet den Markt“. Das kostet etwas Akku. Tippe zusätzlich auf **Akku-Optimierung ausschalten**, sonst kann Android die App nach einiger Zeit trotzdem schlafen legen.
- Wischst du die App aus der Liste der offenen Apps, stoppt alles.


Bekommst du von Claude eine neue Version **nur der Chart-Seite**:

1. Im Repository den Ordner `web` öffnen → **Add file** → **Upload files** → die neue `index.html` hineinziehen → **Commit changes**.
2. Ein paar Minuten warten, bis unter **Actions** alles grün ist.
3. Die APK wie in Schritt 6 neu herunterladen und **über die alte App** installieren. Favoriten und Einstellungen bleiben erhalten. Die Web-App aktualisiert sich von selbst.

Bekommst du ein **neues ZIP** (wenn sich auch die Android-Hülle ändert): ZIP entpacken, im Repository **Add file** → **Upload files** → wieder **alles** hineinziehen (`.github`, `android`, `web`, diese Datei) → **Commit changes**. Gleichnamige Dateien werden einfach ersetzt. Danach weiter mit Punkt 2 und 3.

## Was im Projekt steckt

| Ordner | Inhalt |
|---|---|
| `web/` | Die Chart-Seite, Chart-Bibliothek, App-Symbole, Web-App-Dateien |
| `android/` | Android-Hülle: zeigt `web/` im Vollbild, hält den Bildschirm an, öffnet fremde Links im Browser, holt die Börsendaten ab |
| `.github/workflows/` | Die automatischen Bau-Abläufe für APK und Web-App |
