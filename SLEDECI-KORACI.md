# Sledeći koraci (dogovoreno 2. 12. 2026)

1. **Spojiti PR #41** — glas preko releja (Cloudflare TURN) + iPhone aplikacija preko GitHub-a.
2. **Cloudflare (~10 min, browser):** TURN ključ → Worker `ludnica-turn` (kod `infra/turn-worker.js`) →
   tajne `TURN_KEY_ID` i `TURN_KEY_API_TOKEN` → domen `turn.ludnica.app` → provera. Uputstvo: `infra/README.md`.
   Usput: Billing → Notifications (obaveštenje ako se pojavi trošak).
3. **Apple (Developer nalog je aktivan):** u App Store Connect napraviti aplikaciju **Ludnica!**
   (Bundle ID `com.djordjenovcic.ludnica`, SKU `ludnica`) → API ključ (Admin) → Team ID →
   4 tajne na GitHub-u (`APPLE_TEAM_ID`, `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8`). Uputstvo: `app/README.md`.
4. **Prvo pravljenje aplikacije:** GitHub → Actions → „iPhone aplikacija → TestFlight“ → Run workflow →
   proba na iPhone-u preko aplikacije TestFlight.
5. **Predaja na pregled:** tekst, slike, privatnost i napomena za ispitivača su spremni u `app/store/README.md`.

# Nove igre za sledeću verziju (dogovoreno 5. 12. 2026)

Pravac: igra se sve više **samo preko telefona** (soba bez table). Nove igre se prave tako da
cela igra radi na telefonu; tabla (TV), ako je uključena, samo prikazuje isto. Bez senzora,
samo tapkanje, svako za sebe, a na telefonu se uživo vidi ko vodi.

1. **Trka sa preprekama:** svako ima svog trkača i trči naizmeničnim tapkanjem levo-desno
   (kao Konopac, ali svako za sebe). Kad naiđe prepreka, tapne se „SKOK!“ u pravom trenutku;
   ko ne skoči na vreme, padne i gubi dve sekunde. Na telefonu traka sa svim trkačima.
2. **Brojevi redom:** na ekranu je razbacano 15 brojeva, tapkaju se redom od 1 do 15 što brže.
   Pogrešan broj donosi sekundu kazne. Uživo se vidi do kog broja je ko stigao.
3. **Pronađi drugačiji:** mreža istih emotikona, jedan je malo drugačiji (😀 među 😃).
   Tapneš ga i dolazi sledeća, sve gušća i teža. Ko prvi reši deset, pobeđuje.
4. **Boje:** piše „CRVENA“, ali plavim slovima, a tapne se dugme boje slova, ne reči.
   Deset zaredom, greška nosi kaznu.

Ponuđeno, ali nije izabrano: Sef, Palačinke, Vrteška, Okreni telefon, Tenis, Strelice,
Pogodi ko sam, Pikado, Čekić, Muva, Bokser, Kula, Ritam, Levo-desno, Auto-trka, Kucanje,
Isti par, Šta fali?, Brojanje ovaca, Senka.
