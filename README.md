# Ludnica!

Igre za žurku (ranije „Gužva!“). Igraju se na dva načina:

- **📺 Sa TV-om**: laptop ili TV je **glavni ekran**, a telefoni su **kontroleri**. Uđeš preko QR koda ili šifre sobe i ne instaliraš ništa.
- **🌍 Online (bez TV-a)**: svako igra sa svog telefona, gde god da je. Telefon je jedini ekran: ceo pripada tvojoj igri, a posle svake runde na njemu vidiš ko je šta uradio i kako stoji društvo. Telefon onoga ko napravi sobu ujedno vodi igru. U sobi i između igara možete da se čujete preko 🎙️ Glasa.

## 📲 Instalacija na telefon (PWA)

Igra se može instalirati kao aplikacija, bez prodavnice:
- **Android (Chrome):** na početnoj se pojavi dugme **📲 Instaliraj na telefon**, ili izaberi u meniju „Instaliraj aplikaciju“.
- **iPhone (Safari):** Podeli → **Dodaj na početni ekran**.

Tada se igra otvara preko celog ekrana, sa svojom ikonicom. Uz igru su:
- `manifest.webmanifest`: ime, boje, ikonice,
- `sw.js`: uvek prvo uzima najnoviju verziju sa mreže, a sačuvanu koristi samo bez interneta,
- `icons/`: ikonice, koje pravi `scripts/make-icons.py`,
- `privacy.html`: privatnost, potrebna i za Google Play.

## 📱 Aplikacija za iPhone (App Store)

U folderu `app/` je ista igra upakovana kao aplikacija (Capacitor): prava vibracija na iPhone-u, deljenje kroz meni telefona, ekran se ne gasi tokom igre, pozivnice vode na sajt. Uputstvo za Mac (Xcode, TestFlight, App Store) je u [`app/README.md`](app/README.md). Na sajtu `js/native.js` ne radi ništa.

## 🌍 Jezici (srpski / English)

- Jezik se bira na početnoj (🇷🇸 Srpski / 🇬🇧 English). Prvi put se pogađa po jeziku telefona: srpski, hrvatski, bosanski i crnogorski idu na srpski, a sve ostalo na engleski. `?lang=en` u adresi ga namešta ručno.
- **Soba je na jeziku onoga ko je napravi.** Telefoni koji uđu se sami prebace na taj jezik, da pitanja, pravila i tabla budu isti za sve.
- U kodu se tekst piše u paru, `L('srpski', 'English')`, a sadržaj igara (pitanja, reči) ide po jeziku: `byLang({ sr: [...], en: [...] })` (`js/i18n.js`).
- Najduža reč ima rečnik za svaki jezik: `vendor/words-sr.txt` i `vendor/words-en.txt` (269.870 engleskih reči, MIT licenca).
- Probe (`?local`, `?emu`) su uvek na srpskom, osim uz `&lang=en`.

## Pouzdanost

- **Soba preživljava prekid veze domaćina.** Ako uređaj koji vodi igru ostane bez veze (poziv, zaključan ekran, slab signal), soba se ne briše. Ostali vide „Čekamo domaćina…", a igra se nastavlja kad se veza vrati.
- **Osvežen ekran nastavlja istu žurku.** Ako se TV stranica osveži (ili iPhone izbaci karticu onoga ko je napravio online sobu), stranica preuzme istu sobu i istu šifru. Bodovi za žurku su sačuvani, a igra koja je trajala kreće ispočetka dugmetom **Nastavi ▶**. Stranica se čuva u `localStorage` (`ludnica:host:tv` / `ludnica:host:online`) i vraća se pri osvežavanju (ili u roku od 2 minuta). Sa početne („Nova igra“) uvek se pravi nova soba.
- **Zatvorena stranica domaćina** ne briše sobu odmah (osvežavanje i zatvaranje izgledaju isto): ostali vide „Čekamo domaćina…“, a posle ~25 s i dugme za izlazak. Stara soba se briše kad isti uređaj napravi novu.
- **Igrač se vraća i iz nove kartice.** Ako igrač zatvori karticu i ponovo otvori link usred žurke, vraća se kao isti igrač (telefon pamti svoj ID za tu sobu). Ime i lik se usred žurke ne menjaju.
- **Traka „Nešto je zapelo"** sa dugmetom Osveži pojavi se ako se desi neočekivana greška. Osvežavanje vraća igrača u istu sobu.
- Stara soba sa istog uređaja se briše kad se napravi nova. Ostale sobe starije od 12 sati briše svaka nova soba (bez servera: spisak soba je u `idx/{kanta od 6 h}`, a kantu sme da čita svako tek kad je stara 18 h) — u praksi najkasnije oko dan posle igre.
- **Nova verzija:** stanje i ulazak nose broj verzije (`PROTO` u `js/net.js`). Telefon sa starom verzijom (keš) dobija „Nova verzija — osveži“ umesto prazne stranice; service worker uvek proverava fajlove kod servera (`cache: 'no-cache'`).

## Šta radi

**Poeni u igrama su ujednačeni:** runda obično nosi 1–3 poena, a cela igra oko 10. Za poredak žurke se ionako računa mesto u igri (10/7/5…).

**Kad žurka krene, soba se zaključava:** novi igrači ne mogu da uđu dok se ne pokrene nova žurka. Ko je već u igri može da se vrati (posle osvežavanja stranice ili iz nove kartice).

**Svaki lik samo jednom u sobi:** ako je lik zauzet, na telefonu je posiveo, a glavni ekran dodeli slobodan.

**Tajne ostaju tajne:** sve što igrači ne smeju da znaju pre otkrivanja (odgovori, tajne reči, glasovi, ko je izašao…) ostaje kod glavnog ekrana — u igri su to polja koja počinju sa `_` i nikad ne idu na telefone.

**🎨 Crteži i animacije:** glavni predmeti u igrama su nacrtani (SVG u „strip“ stilu, sa licima i raspoloženjima) umesto običnih emotikona — `js/art.js` i `js/art/<igra>.js`, stilovi u `css/art.css` i `css/games-*.css`. Sve je čist SVG + CSS, pa radi i na tabli u online sobi. Između ekrana preleti „strana stripa“, bodovi za žurku odbrojavaju, a pobedniku na kraju padne kruna uz vatromet.

**🌀 Preokreti — igra se ne može naučiti napamet:** skoro sve u igrama je nasumično (vremena, brzine, broj lažnjaka, zadaci, teme), a runde dobijaju preokrete — drugačija pravila, najavljena žutom nalepnicom na TV-u i telefonu. Uređaj koji vodi igru pamti koje je preokrete društvo već videlo, pa se ne ponavljaju dok se ne prođu svi (`pickTwists` u `js/games/common.js`; za probe `?twist=id1,id2` ili `?twist=off`).

**Pošten znak za reakciju:** u igrama gde se reaguje na znak (Refleks, Dvoboj, Stolice, Pecanje…) znak i zvuk prvo dobija telefon, a TV ga pokazuje ~0,7 s kasnije. Telefon meri vreme od trenutka kad je on prikazao znak, pa sporiji internet ne odlučuje.

**📣 Navijanje:** ko je ispao ili čeka red, na telefonu ima emoji dugmad (👏 😂 😱 🔥 🐔 💩) — emoji sa imenom proleti preko TV-a, a u online sobi preko ekrana svakog telefona.

**TV sa kauča:** igre su napravljene za 1280×720, a na većem ekranu (1080p, 4K) ceo ekran igre se srazmerno uveća, da se sve čita sa 3 metra.

**📸 Slika rezultata:** na kraju žurke telefon nudi **Podeli rezultat** — slika postolja (Viber, WhatsApp, Instagram), napravljena na telefonu.

**Sličica linka:** kad se pošalje link igre, Viber/WhatsApp/Messenger prikažu sličicu i opis (`icons/og.jpg`, pravi je `scripts/make-og.cjs`).

**⏭ Preskoči igru**: prvi igrač (dugme ⏭ u ćošku telefona, uz potvrdu) ili glavni ekran može da preskoči igru koja traje. **Preskočena igra ne nosi bodove za žurku** (da niko ne preskoči igru dok vodi), a žurka ide dalje.

**Spreman ✋**: pre svake igre, dok se čitaju pravila, svako stisne „Spreman“ na telefonu. Igra kreće tek kad su svi spremni, a na TV-u se vidi ko još čeka. Prvi igrač može da je pokrene i ranije („Kreni bez čekanja“). (`?autoready` preskače čekanje; koristi se u probama.)

**Žurka**: u sobi prvi igrač (ili glavni ekran) **štiklira koje igre se igraju**, ili bira **⏱️ 10 / 20 / 40 min** (nasumične igre za toliko vremena, bar po jedna iz svake vrste) / **✅ Sve** / **⚡ Samo blic** (kratke igre). **Nova soba podrazumevano ima žurku od oko 20 minuta** (sve igre traju preko sat vremena, pa društvo ne bi stiglo do postolja i točka); dok vođa ne dira izbor, igre se pri startu prilagode broju igrača. Uz izbor piše i procena trajanja („8 igara · ~19 min“). Igre idu jedna za drugom **nasumičnim redom, ali tako da se vrste smenjuju** (pokret, brzina, rizik i blef, društvo i reči — da ne padnu tri igre kucanja zaredom; vrste su u `js/games/index.js`). **Poslednja igra žurke (od bar 3 igre) je 🏆 finale i nosi duple bodove**, da ima preokreta do kraja. (`?order=reflex,bomb` daje tačan redosled za probe.) Posle svake igre se vide poeni u toj igri i bodovi za žurku. **Bodovi za žurku idu po mestu u igri**, a ne po poenima, jer igre imaju vrlo različite poene: 1. mesto 10, 2. mesto 7, 3. mesto 5, 4. mesto 4, pa 3, 2, 1. Nerešeno znači isto mesto i iste bodove, a ako su svi isti, niko ne dobija ništa. a sledeća igra kreće sama posle 12 s. Prvi igrač može ranije da je pokrene dugmetom **Dalje ▶**. Igre koje traže više igrača nego što ih ima preskaču se. Tokom žurke se vidi **dokle se stiglo („Igra 3/8“)** — na TV-u uz „Spreman“, na telefonu iznad pravila i između igara. Vođa može između igara (ili preko ⏭ usred igre) da stisne **🏁 Završi žurku**: igra koja traje se ne računa i ide se pravo na postolje (ako nijedna igra nije odigrana do kraja — nazad u sobu). Na kraju je **ukupni pobednik**, Točak kazne za onoga sa najmanje ukupnih poena, **▶ Još jedna runda** (još ~10 minuta igara koje nisu igrane, bodovi se nastavljaju) i **Nova žurka**. (`?only` u adresi igra samo izabranu igru; koristi se u probama.)


**🤖 Probaj sam**: dugme na početnoj pokreće kratku žurku (~8 min) protiv dva robota (Robi i Bipa) — bez sobe, imena, servera i interneta (`?online&local&solo`). Igraju se samo igre koje roboti umeju (export `bot` u igri: Refleks, Zaustavi u okviru, Unutrašnji sat, Memorija, Kamen-papir-makaze, Kukavica). Na kraju je poziv „Pozovi društvo“. Proba se ne upisuje u medalje.

**🏅 Medalje i lični rekordi**: telefon pamti (samo kod sebe, `localStorage`, ništa ne ide na server) koliko je žurki odigrao i dobio, medalje po igrama (🥇🥈🥉 za mesto 1–3 u igri, ako je neko ispod tebe) i lične rekorde (najbrži refleks, najbrže potezanje, najtačniji sat, najduži niz u Memoriji). Novi rekord se odmah vidi kao traka na telefonu, na kraju žurke piše „Tvoje medalje večeras“, a sve zajedno je na početnoj pod **Moje medalje**. Kod: `js/stats.js`, a igra prijavljuje rekord kroz export `record`.

**⭐ Ocena u App Store-u**: u aplikaciji se par sekundi posle kraja prave žurke (bar 3 odigrane igre) pojavi Apple-ovo pitanje za ocenu — ne dok se točak vrti, ne onome ko je poslednji, i najviše jednom u 60 dana (`askReview` u `js/native.js`; `?review` ga uključuje u probama).

- **Soba**: glavni ekran otvori sobu sa šifrom od 4 slova i QR kodom. Mogu da uđu najviše 10 igrača, svaki sa imenom i likom.
- **Prvi igrač** (👑) može sa telefona da izabere igru, da je pokrene i da je pokrene ponovo. Igra može da se izabere i na glavnom ekranu.
- **⚡ Refleks**: telefon je mračan, a kad pozeleni i piše **SAD!**, tapni što brže.
  - 🎨 Crteži i animacije: svaki znak tresne uz zrake udara (lažni i pravi potpuno isto), munja udari u pobednika runde, a na telefonu se od prsta širi talas — ili staklo napukne ako si tapnuo prerano.
  - 🌀 Svaka runda je drugačija: lažnjaci (preko 40 reči, 8 boja) iskaču u nasumičnom broju i vremenu, a pravi znak runde uvek piše na ekranu. Preokreti: Druga boja, Treći put, Obrnuto (tapni crveno STOJ!), Reč, Duplo (dva SAD!, sabira se vreme), Mrak (znak samo blesne), Brojanje i Kiša lažnjaka.
  - Poeni: prvi 3, drugi 2, treći 1.
  - Ako tapneš prerano ili na lažni signal (PUŽ!, SAT!, SAĐ!…), dobijaš −1 i ispadaš iz runde.
  - Igra ima 5 rundi, a zamki je sve više. U poslednjoj rundi postoji i zelena zamka „STOJ!“ 😈
  - Vreme reakcije meri sam telefon, pa kašnjenje mreže ne utiče na rezultat.
  - Zvuk i vibracija su isti za svaki znak, i za lažni i za pravi, a na TV-u znak kasni ~0,7 s — gledaj u svoj telefon.
  - Ko je tapnuo i ko je pao vidi se tek na kraju runde („🙈 Mika je pao/la na PUŽ!“), a rezultati se otkrivaju red po red.
- **💣 Bomba**: kod koga je bomba, mora da reši zadatak na telefonu i tek onda bira kome će je baciti.
  - 🎨 Crteži i animacije: bomba sa licem koje se sve više plaši, fitilj koji vidljivo dogoreva i varniči, bomba preleti u luku od igrača do igrača, a eksplozija je pravi stripovski „BUM!“ sa krhotinama, dimom i čađavom žrtvom.
  - 🌀 Svaka runda je drugačija: fitilj ima drugu raspodelu (od 6 do 40 s), a zadaci su laki (žica, račun, tapkanje, pumpanje, nađi drugačiji, šifra, strelica, prebroj bombe, najveći broj). Preokreti: Dve bombe (5+ igrača), Samo u krug, Kratak fitilj, Vruć krompir (bez zadatka) i Tihi fitilj.
  - Zadaci su nasumični:
    - preseci pravu žicu (reč je napisana drugom bojom 😈),
    - izračunaj,
    - tapni bombu N puta,
    - **🎈 napumpaj do zelenog**: svaki tap doda +1 ili +2, a ne znaš koliko. **Ko pretera preko vrha, bomba pukne odmah kod njega**,
    - **nađi drugačiji** emoji među 12 sličnih,
    - **ukucaj šifru** od 3 cifre,
    - **strelica**: tapni ISTO ili SUPROTNO od prikazane,
  - Ko pogreši, ima sekund kazne i dobija novi zadatak.
  - Bomba ne sme odmah nazad onome ko ti ju je dao, osim ako nema nikog drugog.
  - Fitilj je tajan: obično 15–32 s, ali u oko 30% rundi je baš kratak (6–12 s). Bomba se trese i tiktaka sve brže, ali u nasumičnim trenucima, pa se kraj fitilja ne može izračunati.
  - Kod koga pukne: −2, svi ostali +1. Igraju se 3 runde, a svaku počinje nasumičan igrač, nikad onaj kod koga je upravo puklo.
  - Ko nema bombu može da „zeza“ onoga ko je ima (📣 navijanje).
- **🐔 Kukavica**: balon na TV-u se naduvava, a poeni rastu sve brže. Tapni **IZLAZIM!** i uzmi koliko piše.
  - 🎨 Crteži i animacije: nacrtan balon sa licem (miran → nervozan → panika) koji se „pumpa“ na svaki poen, krpice lete kad pukne, nacrtani Lav i Kukavica na rezultatu, a „Lažno pucketanje“ iskoči kao „KRC!“ i ostavi pukotinu.
  - 🌀 Svaka runda je drugačija: balon raste drugom brzinom i puca po drugačijoj „sreći“. Preokreti: Zlatni balon (sve ×2), Brzi balon, Lažno pucketanje, Veliki lav (poslednji izašli +3), Slepo (posle 3 broj se ne vidi) i Lud balon (puca bilo gde, od 2 do 14).
  - Ako balon pukne dok si unutra, dobijaš 0.
  - Dok balon raste, niko ne vidi ko je izašao: nema oznake na tabli ni zvuka, sve se otkriva tek kad pukne.
  - Vrednost je 1 već posle pola sekunde i raste sve brže. Mesto pucanja je tajno: obično između 3 i 6, ponekad već na 2, a najviše na 12.
  - Prvi koji izađe je 🐔 Kukavica runde. Poslednji koji je izašao pre pucanja je 🦁 Lav i dobija +1.
  - Kad pukne, izlasci se otkrivaju redom kako su se desili, pa 💥. Ako svi izađu pre nego što pukne, ekran otkriva dokle je moglo 😱
  - Igraju se 3 runde. Telefon sam broji uživo, a glavni ekran odlučuje koliko si stvarno uzeo.
- **⏱️ Unutrašnji sat**: svi istovremeno pokreću štopericu i pokušavaju da je zaustave tačno na cilju.
  - 🎨 Crteži i animacije: štoperica sa licem kojoj se vrti kazaljka (i koja dobije povez preko očiju kad sat nestane), a na otkrivanju se strelice zabadaju u vremensku liniju — najbliža pogađa metu.
  - 🌀 Svaka runda je drugačija: cilj je bilo koje vreme od 2,5 do 16 s (na 0,05 s), sat se vidi nasumično dugo, a tolerancija raste sa dužinom cilja (+2 do 0,15 s + 2%, +1 do 0,4 s + 5%). Preokreti: Pola od X, Unazad (odbrojavanje do nule), Lažni sat (TV ide brže ili sporije, u bilo kojoj rundi), Tihi start (bez zvuka, telefon blesne), Dva cilja, Ritam (4 otkucaja pa tapni na 8.) i Zapamti (cilj se vidi samo na tren).
  - Igra ima 5 rundi, a ciljevi su svaki put drugi (od 3 do 15 s, na pola sekunde). U poslednjoj rundi sat na TV-u vara: ide sporije ili brže.
  - Sat se vidi samo na početku: 2 s, pa 3 s, pa 1 s, pa nimalo.
  - U poslednjoj rundi sat na TV-u se vidi sve vreme, ali ide sporije ili brže (12–25%), a posle runde piše koliko 😈
  - Ko je već stao ne vidi se i ne čuje do kraja runde. Znak za početak svira sam telefon.
  - Poeni: blizu cilja +2, malo dalje +1 (tolerancija raste sa dužinom cilja). Najbliži u rundi dobija još 🎯 +1.
  - Na kraju runde TV pokaže sve igrače na vremenskoj liniji oko cilja, od najdaljeg ka najbližem.
- **🤠 Dvoboj**: dvoje drže telefon spušten niz telo. Na **PUC!** (na TV-u i zvukom) ko prvi podigne telefon, pobeđuje i dobija +3.
  - 🎨 Crteži i animacije: revolveraši nose šešire, kaktus ih nervozno gleda dok se kotrljan kotrlja, lažnjaci iskaču kao oblačići, „PUC!“ grune kao eksplozija, a gubitniku odleti šešir.
  - 🌀 Svaki dvoboj je drugačiji: lažnjaci (preko 30 reči) imaju nasumičnu boju i zvuk koji nikad ne liči na pucanj, a čekanje je nasumično dugo. Preokreti: Brzo izvlačenje, Dugo čekanje, Trostruki dvoboj (najbrži +3, drugi +1), Kapisle, Velika opklada (+2) i Pucaj u nebo (telefon visoko).
  - Ko se trgne na lažni signal (ČEKAJ…, PIVO!, MAČKA!… — namerno ništa što liči na „PUC“) ili pre vremena, gubi.
  - Ostali se na telefonu klade ko će pobediti. Tačna opklada donosi +1.
  - Znake (lažne i PUC!) svira sam telefon revolveraša, a TV ih pokazuje ~0,7 s kasnije; vibracija je ista za lažnjak i za PUC!.
  - Pucanj važi samo kad telefon iz futrole (vrh jasno ka podu) podigneš do otprilike vodoravno — trzaj zglobom ne važi.
  - Telefon meri nagib (`deviceorientation`). Na iPhone-u se senzori uključuju dugmetom, jer iOS traži dozvolu.
  - Uređaji bez senzora (npr. računar) ne ulaze u dvoboj, samo se klade.
  - Ako nema bar dva telefona sa senzorima, igra se preskače.
  - Parovi se biraju tako da svi igraju podjednako. Sa 2 ili 3 igrača igraju se 3 dvoboja, inače onoliko koliko ima telefona sa senzorima (svako puca dvaput).
- **🗿 Statua**: svi drže telefon, a na njemu je čaša vode. Svaki pokret prosipa vodu, a ko je prospe svu, ispada.
  - 🎨 Crteži i animacije: čaša sa pravim talasima i licem koje se plaši kako voda nestaje (na telefonu se voda naginje sa telefonom), kartica onoga ko prospe pukne kao kamen, a golub i lišće oživljavaju scenu.
  - 🌀 Svaka runda je drugačija: runda traje 30–55 s, a zadaci (preko 40) stižu u nasumičnim razmacima. Preokreti: Zemljotres (zadaci brzo), Ples (dok svira — pleši, kad stane — ni mrd), Na jednoj nozi, Ogledalo, Puna čaša (prosipa se lakše) i Konobar (telefon na dlanu).
  - TV za to vreme izdaje zadatke („Podigni jednu nogu 🦩“, „Zatvori oči 🙈“, „Napravi facu kao da si zagrizao/la limun 🍋“…).
  - Ko ispadne, sme da zasmejava ostale 🤡
  - TV uživo pokazuje svačiju čašu.
  - Poeni: ko izdrži do kraja +3; ispali dobijaju +1 za svakog koga su nadživeli (najviše +2). Svako prosipanje TV pokaže velikom 💦 karticom.
  - Telefon spušten na sto je „previše miran“: piše „Podigni telefon!“ i voda curi. Telefon koji se ne javlja 3,5 s (zaključan, u pozadini) ili igrač koji ode — prosuo je.
  - Igraju se 3 runde, najviše 45 s svaka.
  - Pokret se meri senzorima telefona (žiroskop, nagib i trzaji). Bez bar dva telefona sa senzorima Statua se preskače. Uređaj bez senzora (npr. laptop) tu igru samo gleda.
- **🪢 Konopac**: dva tima se nadvlače. Na telefonu su dugmad LEVO i DESNO, a računa se samo naizmenično tapkanje, kao veslanje. Jedan prst koji zuji ne pomaže.
  - 🎨 Crteži i animacije: pravi teren sa konopcem, mašnom i blatom u sredini — igrači su nacrtani vukači koji se upiru i znoje što se jače tapka, a gubitnici na kraju polete u blato.
  - 🌀 Svaka runda je drugačija: vučenje traje 15–25 s, a timovi se mešaju. Preokreti: Zlatnih 5 sekundi (kraj vuče duplo), Svako za sebe (3/2/1 po tapovima), Sprint, Nokaut (pobeda na pola puta) i Izdajnik (usred runde po jedan iz svakog tima pređe na drugu stranu).
  - Timovi se mešaju svake runde. Tim sa manje igrača nije u nepovoljnijem položaju, jer se snaga deli brojem igrača.
  - Pobednički tim dobija +3 svako, a 💪 najjače ruke runde +2.
  - Igraju se 3 runde po 20 s, a pobeda je i nokautom, kad se mašna izvuče do kraja. Na TV-u i telefonima je traka vremena, a poslednjih 5 s ide veliko odbrojavanje uz pištanje.
  - Glavni ekran računa najviše ~20 tapova u sekundi po igraču.
- **🔤 Najduža reč**: svi dobiju istih 13 slova, a u njima se krije bar jedna duga reč. Za 50 s složi što dužu pravu reč.
  - 🎨 Crteži i animacije: debele strip-pločice se dele jedna po jedna, skaču kad ih tapneš i uskaču u reč, talas i varnice za ispravnu reč, a na kraju se reči kucaju slovo po slovo.
  - 🌀 Svaka runda je drugačija: broj slova (11–15), vreme (40–60 s) i broj rundi se menjaju, a preokreti dodaju pravilo — zlatno slovo ★ koje reč mora da sadrži, „sve na X“, bez jednog samoglasnika, kratke reči (pobeđuje ko nađe najviše), svako svoja slova, slova na kapaljku i „bar N slova“.
  - Reč možeš da pošalješ više puta, a računa se najduža.
  - Proverava je rečnik srpske latinice sa svim oblicima reči (`vendor/words-sr.txt`, oko 249.000 reči, iz `dictionary-sr-latn`, licenca u `vendor/words-sr.LICENSE.txt`).
  - Igraju se 2 runde; u poslednjih 10 s tajmer pocrveni i kucka. Do kraja runde vidi se samo dužina tuđih reči, a pogrešna reč se oglasi samo na tvom telefonu.
  - Poeni: najduža reč +3, druga +2, ostale ispravne +1. Na kraju se reči otkrivaju slovo po slovo, pa najduža moguća reč.
  - Ako rečnik ne stigne (loš internet), igra se preskače umesto da stoji.
- **🤥 Lažov** (3+): neobično pitanje, a svako napiše uverljivu laž. Laži se pomešaju sa istinom i svi glasaju šta je tačno. Pogodiš istinu +2, a za svakog ko poveruje u tvoju laž +1. Svi odgovori se prikazuju isto (mala slova, bez kvačica, brojevi ciframa), pa se istina ne prepoznaje po pisanju; „laž“ koja je zapravo tačan odgovor („tri“ = „3“, drugi padež, greška u kucanju) se odbija. Ako niko ne slaže, runda se samo otkrije, bez poena. Ima 131 srpsko i 153 engleska čudna-ali-istinita pitanja, bez ponavljanja.
  - 🎨 Crteži i animacije: lažljivko kome nos raste sa svakom laži, odgovori se dele kao karte, glasovi slete kao žetoni, pa pečati „LAŽ“ jedan po jedan i zlatni pečat „ISTINA“ na kraju.
  - 🌀 Svaka runda je drugačija: igra ima 3–5 pitanja, a vreme za pisanje i glasanje se menja. Preokreti: samo 20 sekundi za laž, laž od najviše dve reči, istina počinje datim slovom (i tvoja laž mora), pitanje sa brojem (i laž mora imati broj), duplo za svakog koga prevariš, ili posle glasanja birate i najsmešniju laž (+1 autoru).
- **🐑 Crna ovca** (3+): odgovori isto kao većina. Najpopularniji odgovor +3, ostali poklopljeni +1, a ko jedini ostane sam sa svojim odgovorom je crna ovca (−1). Odgovori se porede „skoro isto“ (padež, ćirilica, jedna greška u kucanju), a emoji ne može da se pošalje. Grupe se otkrivaju od najmanje ka najvećoj, pa — BEEE — crna ovca. 62 srpska i 60 engleskih pitanja, bez ponavljanja.
  - 🎨 Crteži i animacije: svaki igrač je nacrtana ovca koja poskoči kad odgovori, stado dotrči u svoju grupu, a crna ovca stoji sama pod reflektorom uz „BEEE!“.
  - 🌀 Svaka runda je drugačija: 4–6 pitanja, promenljivo vreme, a preokreti menjaju pravila — ponekad pobeđuje baš onaj ko je JEDINI sa svojim odgovorom (najveće stado −1), ponekad odgovor mora da počne zadatim slovom („Životinja na slovo K?“), da bude broj ili samo jedna reč, šalješ dva odgovora, imaš 12 sekundi, ili najveća grupa dobija poen za svakog člana.
- **🎨 Nacrtaj!** (3+): jedan crta tajnu reč prstom, a crtež se uživo vidi na TV-u i na telefonima. Ostali pogađaju kucanjem: prvi +3, drugi +2, ostali +1, a crtač +1 za svakog ko pogodi (najviše +3). Svako crta jednom; sa više igrača crtež traje kraće (75 s za 3 igrača, do 40 s za 6+). Pokušaj koji je „skoro tačan“ na TV-u piše samo „🔥 blizu!“, a pogađač to vidi na telefonu. Na pola vremena stiže pomoć (prvo slovo i dužina reči).
  - 🎨 Crteži i animacije: papir zalepljen selotejpom, olovka koja prati poslednji potez, zvezda sa konfetama i pečatom „TAČNO!“ za pogodak i reč koja se na kraju okrene kao karta.
  - 🌀 Svaka runda je drugačija: reč je laka ★, srednja ★★ (crtač +1) ili teška ★★★ (svako ko pogodi +1, crtač +1), vreme i trenutak pomoći (nasumično slovo) se menjaju. Preokreti: jedan potez, bez boja, najviše N poteza, blic, naslepo, brzo, bez pomoći (+1 za pogodak), naopačke, debela olovka, druga ruka.
- **🎯 Najbliži**: pitanje čiji je odgovor broj. Procene se prikazuju na brojevnoj liniji, a najbliži dobijaju +3, +2 i +1 (isti razmak = isto mesto). Može da se kuca „1.500“, „1,5“ ili „2 miliona“ (tačka pa tri cifre su hiljade). Ima 242 srpska i 280 engleskih pitanja, većinom „ludih“ (Jugo, ćevapi, rekordi…), i ne ponavljaju se dok se ne prođu sva (pamti uređaj koji vodi igru).
  - 🎨 Crteži i animacije: meta u koju se zabadaju strelice dok stižu procene, metar na kome procene padaju kao čiode, zastavica sa tačnim odgovorom i zvezda za najbližeg.
  - 🌀 Svaka runda je drugačija: 4–6 pitanja, promenljivo vreme, a preokreti menjaju bodovanje — „Ne prelazi!“ (preko tačnog = 0), duplo, opseg od–do (najuži tačan pobeđuje), zona (do 10% +3, do 25% +1, mogu svi), samo 12 sekundi, trag koliko cifara ima odgovor, ili „pobedi gomilu“ (bliži od proseka svih procena +2).
- **👀 Ko bi pre?** (3+): pitanje o društvu i tajno glasanje. Ko glasa kao većina dobija +2 (ako bar dvoje glasa za istu osobu). Ko je za koga glasao ostaje tajna — vidi se samo koliko je ko dobio glasova; ako svako glasa za nekog drugog, nema poena. 65 srpskih i 65 engleskih pitanja.
  - 🎨 Crteži i animacije: stubovi rastu sa igračem na vrhu, kruna padne na pobednika uz reflektor i varnice, a pitanje „naslepo“ se okrene tek na otkrivanju.
  - 🌀 Svaka runda je drugačija: 4–6 pitanja i promenljivo vreme, a preokreti donose obrnuta pitanja („Ko bi NAJMANJE…“), dupli glas, pogađanje koliko ćeš TI glasova dobiti (+1), glasanje naslepo (pitanje se vidi tek na kraju), zabranu glasanja za sebe, 8 sekundi za odluku ili izbor samo između dvoje igrača. Glasanje ostaje tajno.
- **🕵️‍♂️ Uljez** (3+): svi imaju istu reč, osim uljeza, koji ima sličnu i ne zna da je uljez. 3 runde, u svakoj svako kaže po jednu asocijaciju naglas (ko je izašao, preskače se), pa se glasa. U online sobi glas ostaje uključen tokom ove igre. Poeni: glas za uljeza +2; uljez +1 za svaki glas koji ode na nekog drugog (do +3), +2 ako se izvuče, a uhvaćen uljez koji pogodi reč +2.
  - 🎨 Crteži i animacije: govornik pod reflektorom, listići koji upadaju u glasačku kutiju, lupa koja pređe preko igrača i stane na uljezu (ili zbunjeno padne — „NEMA ULJEZA!“), a tajna reč na telefonu je karta koja se okrene.
  - 🌀 Svaka runda je drugačija: broj rundi, vreme za reč i redosled se menjaju, a parova reči ima triput više. Preokreti: dva uljeza, uljez zna (ima samo trag), dva kruga, tri reči, pantomima, brzopotezno, „na slovo X“ — a ponekad uljeza uopšte nema (otkrije se tek na kraju; glas „🤷 Nema uljeza“ tada +2).
- **🧠 Memorija**: na par sekundi se pokaže niz simbola, pa ga ponoviš na telefonu. Namerno prosto: simboli su uvek isti (8 poznatih, tastatura se ne menja), niz raste 4 → 5 → 6 → 7 → 7, a u poslednjoj rundi su simboli namerno slični (zamke 😈). Simbol se računa samo na svom mestu: ceo niz tačno +2, bar pola na pravom mestu +1. U online sobi se niz vidi na samom telefonu, u jednom redu. Na kraju runde tvoj niz stoji ispod tačnog, sa ✔/✘ po simbolu. (Teme koje se menjaju, preokreti i bodovanje „skoro tačno“ su izbačeni — igra je vraćena na prvu verziju.)
  - 🎨 Crteži i animacije: simboli su strip-karte koje se okreću u 3D i zasvetle uz talas, tačan niz na kraju „zatalasa“, a odgovori se porede red po red uz pečate ✔/✘.
  - 🌀 Svaka runda je drugačija: druga tema simbola, a niz je kratak na početku (3–4) i raste do najviše 7. Preokreti su samo laki: 🔁 dva puta (niz se prikaže dvaput) i ⚡ munjevito.
- **🌀 Lavirint** (blic): svi imaju isti lavirint, a kuglica se vozi naginjanjem telefona (na računaru strelicama ili prevlačenjem — svi istom brzinom, najviše jedno polje na 0,12 s). Na TV-u se vide svi kako jure. Prvi do 🏁 dobija +5, pa +3, +2, a ostali koji stignu +1. Poredak se računa po vremenu koje izmeri sam telefon.
  - 🎨 Crteži i animacije: lavirint u strip stilu, zastavica koja se vijori, ključ koji se vrti, portali-vrtlozi i led koji sija; kuglica je lik sa očima koji ostavlja trag, a na cilju prasne vatromet i iskoči medalja.
  - 🌀 Svaka runda je drugačija: veličina lavirinta, start i izlaz (bilo gde, ali daleko) i broj prečica su nasumični. Preokreti: 🌑 mrak (vidiš samo oko kuglice), 🔄 obrnute komande, 🔑 prvo ključ pa izlaz, 🧊 klizanje do zida, 🟣 portali.
- **🎯 Zaustavi u okviru** (blic): tapni da kvadratić stane u okvir. Sredina okvira +2, ostatak okvira +1, promašaj 0. Svaka runda je brža, a u poslednjim rundama se pomera i okvir. Na kraju runde TV pokaže gde je stao svačiji kvadratić, na jednoj traci.
  - 🎨 Crteži i animacije: stazom juri Kvadratić sa licem i linijama brzine, okvir je parking-meta; kočenje ostavlja tragove i prašinu, pogodak u sredinu donosi prasak „SAVRŠENO!“.
  - 🌀 Svaka runda je drugačija: brzina, širina i mesto okvira, početna tačka i način kretanja (ravnomerno, „klatno“, samo s leva na desno). Preokreti: 👻 duh, 🎯 dva okvira, 🏃 okvir beži, 🛑 slabe kočnice, 🔻 okvir se skuplja, 🔬 mini okvir (+3/+2).
- **✊ Kamen, papir, makaze** (blic): svi biraju istovremeno (ili 🎲 nasumično) i svako igra protiv svakog. Kad svi izaberu, TV izviče „Kamen… papir… makaze… SAD!“. Više pobeda nego poraza +1, a ruka koja pobeđuje najpopularniju ruku runde još +1. Poslednja runda nosi duplo.
  - 🎨 Crteži i animacije: crtane šake (i gušter, Spok, bunar), pesnice pumpaju u taktu izvikivanja, najčešći duel runde se odigra kao sudar uz prasak („TRAS!“, „CVAK!“…), a pobednici dobijaju krunu.
  - 🌀 Svaka partija ima 4–6 rundi i drugačije vreme za izbor. Preokreti su samo ✖️ dupli poeni i ⚡ brzi prsti.
- **🔨 Krtica** (blic): na telefonu je 9 rupa, a krtice iskaču svima istim redom. 🐹 donosi +1, ⭐ +3, a 💣 −2. Sve su brže kako runda odmiče, a poslednje 3,5 s je ⭐ zlatna groznica (skoro same zlatne krtice, uz poneku bombu). Za rundu: najviše pogodaka 3, pa 2, pa 1.
  - 🎨 Crteži i animacije: krtica, zlatna krtica, pacov, bomba i detelina iskaču iz rupa uz grumenje zemlje; udarac je zamah čekića, prasak „TRAS!“ i zvezdice oko glave, a zlatna groznica svetluca.
  - 🌀 Svaka runda je drugačija: dužina, tempo (sve brže, stalno, naleti), udeo bombi i zvezda; retko iskoči 🍀 (+5). Preokreti: 🌊 talasi, ⭐ groznica na početku, 👯 parovi. Tuđi udarci se ne vide i ne čuju — svako vidi samo svoje.
- **🔥 Šibice** (3+): svako vidi svoju šibicu samo otprilike (kratka / srednja / duga — „duga“ ne mora da bude najduža), pa je zadrži ili zameni naslepo sa nekim. Zamene idu redom kojim su poslate, a TV ih na kraju odigra jednu po jednu. Najduža +3, najkraća −1, ostali +1.
  - 🎨 Crteži i animacije: drvene šibice sa plamenom koji treperi, zamene lete u ukrštenim lukovima, na kraju pobednička bukne a gubitnička dogori uz dim; džoker je karta koja se okreće.
  - 🌀 Svaka runda je drugačija: dužine u cm, koliko je procena mutna (3 ili 5 „korpi“) i vreme za odluku. Preokreti: 🔻 najkraća pobeđuje, 🔁 obavezna zamena, 🃏 tajni džoker (+2), 🔍 oštro oko, 🙈 naslepo, ⚖️ zlatna sredina, 👀 proviri.
- **⚽ Penali**: jedan na jedan, jedan šutira, a drugi brani. Obojica tajno biraju ⬅️ levo, ⬆️ sredinu ili ➡️ desno (strane gledano kao na tabli), a ostali pogađaju kuda ide šut. Gol: strelac +2. Odbrana: golman +2. Navijač koji pogodi stranu šuta: +1. Svako šutira i svako brani (sa dvoje po 3 penala, sa troje i četvoro po 2, sa više po 1). Ko ne izabere: strelac šutira nasumično, a golman ostaje na sredini. Pre otkrivanja ide zalet i pištaljka, a TV pamti kuda je ko šutirao i skakao, pa se protivnik može „čitati“.
  - 🎨 Crteži i animacije: gol sa mrežom i publikom, golman koji se baca, lopta sa tragom, mreža se zatrese na gol, „PAF!“ na odbranu.
  - 🌀 Svaki penal može da ima preokret: ↔️ bez sredine, 📡 golman vidi navijače, 🎯 šest polja (odbrana +3), 🧤 široki golman (gol +3, odbrana +1), 🧠 bez istorije, ⚡ brzi penal.
- **🪑 Muzičke stolice** (blic): muzika svira (na TV-u, a u online sobi na svakom telefonu). Kad stane i ekran pozeleni **SEDI!**, svi tapnu. Stolica ima jedna manje nego igrača, pa najsporiji ispada. Brzina se meri na samom telefonu, da internet ne odlučuje: sa TV-om telefon prvi pozeleni i sam odsvira znak, a muzika na TV-u stane malo posle. Ponekad muzika stane **lažno** (ekran ne pozeleni), a ko tada tapne, ili tapne dok muzika svira, ispada odmah. Lažna pauza vibrira isto kao prava. Igra se dok ne ostane jedan, a ispali navijaju (📣). Za svaku rundu na stolici +1, a pobednik još +3.
  - 🎨 Crteži i animacije: igrači plešu u krug oko nacrtanih stolica, na „SEDI!“ jurnu ka njima, ko sedne tresne na stolicu, a ko ostane bez nje dobije reflektor i propadne kroz pod.
  - 🌀 Svaka runda je drugačija: druga melodija i tempo, dužina muzike i 0–3 lažne pauze (🤫 tišina, 🐌 usporavanje, 🟡 lažno „SEDI?“ dok muzika svira). Preokreti: 🪑 dve stolice manje, ❄️ zamrzni, 🟡 zadirkivanje, ⚡ brza muzika, ✌️ dupli tap, 🔇 bez muzike.
- **🔫 Vodeni pištolj**: pištolj ide u krug, a u jednoj od 6 komora je voda (tajno). Na potezu biraš 💦 **Okini** ili 👉 **Dodaj dalje** (dodaje se samo jednom po rundi). Svaki okidač koji prođe nosi sve više: +1, +2, +3… Koga pokvasi: −3 i runda je gotova. Tabla i telefon rečima kažu gde je voda („voda je u 1 od 5 komora“), a na samim dugmadima piše šta donose („prazno +2 · voda −3“, „bez rizika · samo jednom po rundi“). Posle okidanja ide „klik… klik…“ pa tek onda ishod. Ko ne odluči na vreme, dodaje ako može, a inače okida; ko izađe dok je na potezu, preskače se. Sa dvoje i troje igrača igraju se 3 runde, a sa četvoro i više 2.
  - 🎨 Crteži i animacije: pištolj sa burencetom koje se okreće nišani u igrača na potezu, „KLIK!“ kad je suvo, a na „PLJAS!“ mlaz pokvasi metu koja ostane da kaplje.
  - 🌀 Svaka runda je drugačija: 5–8 komora i drugačije vreme za potez. Preokreti: ⚡ brzi okidač, 🚫 bez dodavanja, ✖️ dupli rizik (okidač duplo, voda −6), 💦 dve mokre komore, 🔄 dodavanje obrće smer.
- **🍾 Šampanjac** (blic, pokret): svi mućkaju telefon što jače mogu. Na tabli svakom raste pritisak u boci, a kome prvom izleti čep, dobija +3, drugi +2, treći +1. Tri runde, svaka traži više mućkanja (45, 60, 80). Pobednik runde je onaj čiji telefon izmeri najkraće vreme do čepa (mreža ne odlučuje). Na TV-u 📳 znači da igrač mućka, a 👆 da tapka (tapkanje je ograničeno na ~7 u sekundi).
  - 🎨 Crteži i animacije: svako ima svoju bocu sa licem koja se trese kad mućkaš, pena raste, čep leti uz „PUF!“ i mlaz pene, a na telefonu su boca i manometar.
  - 🌀 Svaka runda je drugačija: koliko mućkova treba i koliko traje. Preokreti: 🚦 crveno-zeleno, 🕳️ boca curi, 🏃 sprint, 🏔️ maraton, 🙈 naslepo, 🙃 naglavačke.
- **🤠 Rodeo** (pokret): telefon je bik. Tabla izvikuje komande **nagni levo / nagni desno / protresi / miruj / naopako**, a vremena je sve manje. Ko ne stigne ili se mrdne na „MIRUJ“, pada. U svakoj rundi poslednji na biku dobija +3, ko je pao pre njega +2, pa +1 (ko padne prvi, ništa). Ako svi padnu na istoj komandi, niko ne ispada. Igraju se **3 runde**, a u svakoj svi ponovo kreću. Nagib i naopako važe tek kad telefon držiš mirno oko 0,3 s (tresenje ne pomaže), a rok meri sam telefon, pa spora mreža ne obara.
  - 🎨 Crteži i animacije: nacrtan bik zauzima pozu svake komande, jahači sa šeširima skakuću mu na leđima, a ko padne odleti u luku u prašinu sa zvezdicama oko glave.
  - 🌀 Komande su jednostavne (levo, desno, protresi, naopako, miruj), a nasumični su broj protresanja, dužina MIRUJ i broj komandi u rundi. Bez preokreta — teže varijante su izbačene.
- **🎣 Pecanje** (pokret): držiš telefon mirno kao štap. Plovak ponekad samo zaigra (lažno), a kad riba zagrize i piše **VUCI!**, podigneš ili trgneš telefon (računa se i promena nagiba od oko 20°, a tap je uvek rezerva). Prvi +2, drugi +1. Svaki tap ili trzaj pre VUCI! je prerano: −1 i bez mamca u toj rundi. Lažni trzaj plovka vibrira isto kao pravi ugriz, a sa TV-om telefon prvi pokaže VUCI!. Pet rundi, svaka sa drugom „ribom“.
  - 🎨 Crteži i animacije: jezerce sa talasima i plovkom, senka ribe na lažni trzaj, pljusak kad zagrize, riba koja iskače na udici i prazna udica za one koji trgnu prerano.
  - 🌀 Svaka runda je drugačija: 20 vrsta „ulova“ (i retke), čekanje nekad kratko a nekad dugo, 0–4 lažna trzaja raznih vrsta, ugriz kraći ili duži. Preokreti: 🐠 zlatna ribica (+3, tren), 🎣 dva ugriza, 😬 nervozna riba, 🌫️ mutna voda, 🦈 ajkula (vuci 3 puta).
- **🥔 Vruć krompir** (blic, pokret): svakom se krompir greje, a hladi se mućkanjem. Tempo koji treba raste bez granice (posle 27 s sve brže). Ko uspori, izgori i ispada. Svako ko te nadživi dobija +1, a poslednji još +3. Ako vreme istekne, pobeđuje najhladniji krompir.
  - 🎨 Crteži i animacije: krompir sa licem ide od opuštenog preko znojavog i usijanog do ugljenisanog („TSSS!“), hladni talas ga zaledi, a pobednik nosi naočare za sunce.
  - 🌀 Svaka igra je drugačija: početni tempo, koliko brzo raste, kad krene ludilo i oblik (ravnomerno, talasi, skokovi). Preokreti: ❄️ hladni talasi, 🔥 vruće-hladno, 🥔 dupli krompir, 🛑 stani-kreni, ⚡ skokovi, 🙈 naslepo.
- **Igre sa pokretom** koriste senzor pokreta telefona (`js/games/motion.js`). Na iPhone-u se pre igre jednom stisne „🔓 Uključi senzore“. Telefon bez senzora (ili računar) dobija zamenu: tapkanje po ekranu ili dugmad.
- **🕵️ Saboter** (bar 3 igrača): svake runde jedan igrač je tajni saboter, a uloga mu stiže privatno na telefon.
  - 🎨 Crteži i animacije: špijun pod reflektorom kome na otkrivanju spadne maska uz pečat „UHVAĆEN/A!“, sirena i crveni blesak kad nekog sabotiraju, glasačka kutija, a na telefonu led, vrtlog, oblaci magle i med koji curi.
  - 🌀 Svaka runda je drugačija: zadaci se mešaju (boja reči, boja slova, prebroj tačke, strelica, koja sličica je drugačija, račun, najveći broj, čega ima najviše), broj zadataka i tempo se menjaju, a saboter svake runde dobija druge 4 moći (zamrzni, izmešaj, smanji, obrni, magla, lažna dugmad, med). Preokreti: dva sabotera, tihi saboter, TV haos, turbo, tajne sabotaže, trag — a ponekad sabotera uopšte nema (to se sazna tek na kraju; glas „🤷 Niko“ tada donosi +2).
  - Ostali rešavaju brze zadatke: na TV-u piše boja, napisana drugom bojom, a na telefonu tapneš tu boju.
  - Svi telefoni izgledaju isto: ulogu vidiš samo dok držiš prst na ekranu, a saboter tapka boje kao svi (ne broje mu se).
  - Saboter za to vreme kvari ekrane drugima (moći otvara dugim pritiskom na prazan deo ekrana): 🧊 zamrzne, 🌀 izmeša dugmad, 🔍 smanji ih ili 🙃 okrene ekran naopačke.
  - Posle zadataka svi glasaju ko je saboter. Glasovi se otkrivaju red po red, pa tek onda saboter.
  - Poeni po rundi: bar 5 od 6 tačnih +1, pogodiš sabotera +2; saboter +1 po sabotaži (najviše +3) i +3 ako se izvuče.
  - Da se saboter ne bi odao: TV ne pokazuje ko je odgovorio, brojač sabotaža se vidi tek na kraju, a i sam TV ponekad nasumično sabotira nekoga (često baš sabotera).
  - Igraju se 4 runde, a sabotera svake runde bira sreća: isti može biti više puta (ali najviše dva puta zaredom), a neko nijednom.
- **🎡 Točak kazne**: na kraju igre poslednji vrti točak. Pokreće ga glavni ekran ili prvi igrač sa telefona.
  - Kazne može da upiše društvo sa telefona, u sobi pre igre. Ostatak točka (8 polja) dopunjuju podrazumevane: „Imitiraj nekog iz sobe…“, „10 čučnjeva, odmah!“…
  - Žrtva dobija kaznu i na svoj telefon.

## Online soba (bez TV-a)

- 📱 **Telefon je jedini ekran:** nema umanjene „TV“ table — sve što bi na TV-u videli svi, telefon crta sam, u svojoj meri:
  - **📊 Posle runde** iskoči spisak svih igrača: šta je ko uradio (vreme, odgovor, za koga je glasao…), koliko je dobio (+2 / −1) i koliko ima. Tvoj red je označen. Spisak čeka da prođe otkrivanje (ko je saboter, zamene slamki…), a u tajnom glasanju („Ko bi pre?“) ne piše ko je koliko dobio.
  - **Između igara:** postolje igre i poredak žurke sa bodovima koje je ko upravo dobio. **Na kraju:** postolje sa krunom, a točak kazne se stvarno vrti na svakom telefonu.
  - **Ko gleda** (ispao, čeka red, nije u dvoboju) vidi ono što mu treba: ko se bori i na koga se kladio, ko je još u igri, zadatke i dojave u Saboteru, timove u Konopcu… Emoji navijanja proleti preko ekrana svima.
  - Jedino dugme preko igre je **⏭** (preskoči / završi) kod onoga ko vodi sobu.
- 🎙️ **Glas:** u online sobi su dva dugmeta: **🎙️ Glas** (mikrofon i zvuk drugih zajedno) i **🎵 Muzika**. Čujete se u sobi, dok se čitaju pravila (do „Spreman“) i između igara. Dok igra traje, tišina. Ako veza pukne, telefoni se sami ponovo povežu. Pored glasa se vidi za svakog da li ste povezani (✅ / ⏳ / ❌).
  - **📡 Preko servera:** telefoni na različitim mrežama, a naročito na mobilnim podacima, često ne mogu da se povežu direktno. Ako direktna veza ne proradi za 5 sekundi, glas sam pređe na našu Firebase bazu. Zvuk se seče na komade od 0,4 s, sažima na kvalitet telefonskog razgovora (8 kHz, 4 KB u sekundi) i šalje samo dok neko priča. Kasni oko pola sekunde do sekunde. Dok se čuje neko drugi, tvoj telefon ne šalje, da se zvuk iz zvučnika ne bi vraćao kao eho, pa je malo kao voki-toki. Troši besplatnu količinu Firebase-a (10 GB mesečno), što je desetine sati pričanja.
  - **🛰️ Relej (TURN, Cloudflare):** kad je podešen (`infra/README.md`, Worker na `turn.ludnica.app`), glas preko različitih mreža ide punim kvalitetom; rezervni put preko baze se koristi tek ako ni relej ne uspe za 12 s.

- Na početnoj klikni **🌍 Online soba**, upiši ime, pa **📤 Pozovi društvo** pošalje link (ili kopira link na računaru).
- Ostali uđu preko linka ili šifre.
- Telefon onoga ko je napravio sobu vodi igru: dok traje partija, ne sme da ga zaključa niti da izađe iz browsera. Ekran se ne gasi sam (Wake Lock), gde browser to dozvoljava.
- U Dvoboju telefon u „futroli“ sam pušta zvuk za lažne signale i za PUC!
- Tehnički: glavni ekran radi nevidljivo na kreatorovom telefonu i šalje samo stanje igre; svaki telefon iz njega crta svoj ekran (`roundTable`, `podium`, `renderWheelOnline` u `js/player.js` / `js/wheel.js`). Šta piše uz igrača u spisku posle runde kaže sama igra (`roundNote(g, p, players)` u `js/games/<igra>.js`; po želji i `roundDelay`, `roundReady`, `resultSteps`, `roundDeltas`). Ko je svoje završio, pri dnu vidi „⏳ Čekamo: …“ — na koga se čeka kaže igra (`waitingFor(g, players)`).
- Telefoni sa starijom verzijom aplikacije (koja još prikazuje „tablu“ na vrhu ekrana) i dalje rade u istoj sobi: novi telefon pri ulasku javi `nb: 1`, a domaćin HTML table (`board`) šalje samo dok je u sobi neko ko to nije javio.

## Pokretanje

```bash
python3 -m http.server 4180
```

Otvori http://localhost:4180 i klikni **📺 Napravi sobu**. Zatim klikni **➕ Otvori igrača u novoj kartici** dva ili više puta.

### Mrežni režimi

| Režim | Kada | Kako igrači ulaze |
|---|---|---|
| **Firebase** | `js/firebase-config.js` je popunjen | pravi telefoni, preko QR koda ili šifre |
| **Lokalni** | config je `null`, ili je u adresi `?local` | kartice istog browsera (`BroadcastChannel`) |
| **Emulator** | u adresi je `?emu` | Firebase emulator na ovom računaru, za probe |

## Podešavanje Firebase-a (jednom)

1. Na [console.firebase.google.com](https://console.firebase.google.com) napravi projekat, npr. `ludnica`. Google Analytics nije potreban.
2. **Build → Realtime Database → Create database**. Lokacija može biti `europe-west1`. Počni u *locked mode*.
3. U istoj bazi otvori karticu **Rules**, zameni sadržaj onim iz [`database.rules.json`](database.rules.json) i klikni **Publish**.
   - Pravila dozvoljavaju samo sobe sa šifrom od 4 velika slova i samo poznata polja, uz ograničenu veličinu poruka. Sve ostalo je zabranjeno.
4. **Project settings → General → Your apps → Web (`</>`)**: registruj aplikaciju (Hosting nije potreban) i kopiraj `firebaseConfig`.
5. Nalepi ga u [`js/firebase-config.js`](js/firebase-config.js) umesto `null`.

Baza se ne puni: kad uređaj napravi novu sobu, briše svoju prethodnu, a usput i do nekoliko tuđih soba starijih od 12 sati (pravila baze to dozvoljavaju samo za tako stare sobe). Zatvaranje stranice sobu ne briše odmah (osvežavanje i zatvaranje izgledaju isto) — samo je označi da je domaćin odsutan (`onDisconnect`).

### Zaštita baze (anonimna prijava)

- U Firebase konzoli: **Authentication → Sign-in method → Anonymous → Enable** (već uključeno za `guzva-a515a`).
- Svaki uređaj se tiho prijavi anonimno (bez imena, lozinke i e-maila; `vendor/firebase/firebase-auth.js`).
- Pravila (`database.rules.json`, nalepiti u **Realtime Database → Rules → Publish**):
  - bez prijave nema ni čitanja ni pisanja;
  - sobu (stanje igre, tablu, sanduče igrača, brisanje) menja samo nalog koji ju je napravio (`owner`); nova soba mora da upiše sebe kao vlasnika, a tuđu sobu sme da obriše samo ako je starija od 12 sati;
  - svi prijavljeni čitaju samo `state`, `board`, `sfx`, `closed` i `createdAt`; sanduče (`inbox/{nalog}/{igrač}`) i glas preko servera (`peer/{nalog}/{igrač}`) čita i briše samo nalog kome su namenjeni — tajne uloge i reči ne vidi niko drugi;
  - poruka telefona nosi svoj nalog (`u`), a baza proverava da je pravi; glavni ekran igrača veže za nalog kojim je ušao, pa niko ne može da igra „u tuđe ime“ (nova kartica preuzima igrača bez veze samo uz tajni ključ koji je telefon dobio pri ulasku);
  - poruke (`toHost`, `peer`) idu samo u sobu koja postoji;
  - glas preko servera nosi nalog pošiljaoca, a telefon prima samo zvuk i proverava da je pošiljalac baš taj igrač (`ru` u stanju sobe).
  - **Posle svake promene `database.rules.json` pravila treba ponovo nalepiti u konzolu (Rules → Publish)** — odmah posle objave sajta.
- Proba: `LUDNICA_NET=emu node tests/security.cjs` (pokušava da vara i očekuje da baza i glavni ekran odbiju).

## 📊 Koliko se igra (brojke)

Stranica **[ludnica.app/stats.html](https://ludnica.app/stats.html)** (nije nigde povezana, pretraživači je ne prikazuju): otvaranja sajta, žurke po danu, koliko ljudi u društvu, TV / samo telefoni / sam, koje igre se najviše igraju i preskaču, jezik, žurke sa glasom.

- Broji **samo sajt ludnica.app** — iPhone aplikacija ne šalje ništa (zato se u App Store-u ništa ne menja), a ni probe na računaru (`localhost`, `?local`, `?emu`).
- `js/usage.js`: posle svake žurke / igre šalje samo +1 na zbirove za taj dan (`usage/d/<dan>` u bazi, REST `PATCH` sa `increment`), bez imena i bez ičega o uređaju.
- Pravila baze: `usage` svi čitaju, a upis sme samo da poveća broj (najviše +50 odjednom) — ne može da se briše ni smanjuje. **Posle objave nalepiti nova pravila u konzolu (Rules → Publish)**, inače brojač ne može da upiše.
- Glas: koliko je potrošeno za razgovor uživo vidi se u Cloudflare-u (**Realtime → TURN**, besplatno je prvih 1000 GB mesečno).
- Proba: `node tests/usage.cjs` (sa `?usagelog` ništa ne ide na server); stranica sa probnim brojkama iz emulatora: `stats.html?emu`.

## Objavljivanje (GitHub Pages)

Workflow [`.github/workflows/pages.yml`](.github/workflows/pages.yml) objavljuje sajt pri svakom push-u na `main`.

Jednom podesi: **Settings → Pages → Build and deployment → Source: GitHub Actions**.

Adresa sajta je **https://ludnica.app/** (domen u Cloudflare-u: jedan CNAME zapis `@ → djordjenovcic.github.io`, „DNS only“; na GitHub-u Settings → Pages → Custom domain `ludnica.app`, Enforce HTTPS). Stara adresa `https://djordjenovcic.github.io/ludnica/` sama preusmerava na novu. Senzori (Dvoboj, Statua) traže HTTPS, a GitHub Pages ga ima.

## Automatska proba

Probe igraju celu partiju sa tri igrača.

```bash
python3 -m http.server 4180 &
node tests/play.cjs http://localhost:4180 [folder-za-slike]   # Refleks, jedan igrač namerno tapne prerano
node tests/bomb.cjs http://localhost:4180 [folder-za-slike]   # Bomba, botovi rešavaju zadatke i bacaju
node tests/chicken.cjs http://localhost:4180 [folder-za-slike] # Kukavica, jedan izlazi rano, jedan kasno, jedan nikad
node tests/clock.cjs http://localhost:4180 [folder-za-slike]   # Unutrašnji sat, proverava i preciznost merenja
node tests/duel.cjs http://localhost:4180 [folder-za-slike]    # Dvoboj, svi senzorima, jedan se trgne
node tests/statue.cjs http://localhost:4180 [folder-za-slike]  # Statua, jedan miran, dvojica protresu telefon
node tests/rope.cjs http://localhost:4180 [folder-za-slike]    # Konopac + Točak kazne (i upis kazne usred osvežavanja)
node tests/sabotage.cjs http://localhost:4180 [folder-za-slike] # Saboter, provera da TV otkriva pravog sabotera
node tests/online.cjs http://localhost:4180 [folder-za-slike]   # Online soba bez TV-a: Refleks i Bomba, spisak posle runde i postolje na telefonima
node tests/phone-only.cjs http://localhost:4180 [folder-za-slike] [390x844] # Telefon bez table: ⏭ ne stoji preko igre, spisak posle runde, navijanje, postolje, točak; „tabla“ samo za stare telefone
xvfb-run -a python3 tests/webkit-phone.py http://localhost:4180 <folder-za-slike> # Ista proba u WebKit-u (motor Safarija / iPhone-a) — priprema i pokretanje su opisani na vrhu fajla
node tests/words.cjs http://localhost:4180 [folder-za-slike]   # Najduža reč: najduža moguća, kraća, izmišljena reč
node tests/social.cjs all http://localhost:4180 [folder-za-slike] # Lažov, Crna ovca, Najbliži, Ko bi pre?, Uljez, Memorija, Nacrtaj!
node tests/blitz.cjs all http://localhost:4180 [folder-za-slike]  # Lavirint, Zaustavi u okviru, Kamen-papir-makaze, Krtica, Šibice
node tests/penalty.cjs http://localhost:4180 [folder-za-slike]   # Penali: svaki ishod i poeni
node tests/chairs.cjs http://localhost:4180                      # Muzičke stolice: rani tap, redosled ispadanja, poeni
node tests/squirt.cjs http://localhost:4180                      # Vodeni pištolj: okidači +1,+2,…, voda −3, dodavanje jednom
node tests/motion.cjs all http://localhost:4180                  # Šampanjac, Vruć krompir, Pecanje, Rodeo (preko zamene za senzore)
node tests/voice-relay.cjs http://localhost:4180               # Glas preko servera (treba emulator)
node tests/voice.cjs http://localhost:4180                     # Glas: svi se povežu, čuju se uz pravila, tišina u igri, dugmad
node tests/host-away.cjs http://localhost:4180                  # Domaćin izgubi vezu pa se vrati (treba emulator)
node tests/security.cjs http://localhost:4180                   # Pokušaji varanja preko baze moraju da budu odbijeni (treba emulator)
node tests/late-join.cjs http://localhost:4180 [folder-za-slike] # Ulazak u online sobu dok igra traje (ime mora moći da se upiše)
node tests/resilience.cjs http://localhost:4180                  # Isti lik, preskakanje na pravilima, navijanje, osvežen TV, povratak igrača iz nove kartice
node tests/online-reload.cjs http://localhost:4180               # Kreator online sobe osveži stranicu usred žurke → ista soba, „Nastavi“
node tests/moderation.cjs http://localhost:4180                 # Ružne reči → ***, izbacivanje igrača, loš id/link, nova verzija, smanjeno kretanje
node tests/twists-a.cjs http://localhost:4180 all                # Preokreti u Refleksu, Bombi, Kukavici, Satu, Dvoboju, Statui i Konopcu
node tests/party.cjs http://localhost:4180 [folder-za-slike]     # Žurka: ~20 min podrazumevano, „Igra n/N“, završi ranije, još jedna runda, pitanje za ocenu
node tests/medals.cjs http://localhost:4180 [folder-za-slike] [0|1|2] # Medalje i lični rekordi (treći broj = čiji telefon upisuje)
node tests/solo.cjs http://localhost:4180 [folder-za-slike] [igre] # „Probaj sam“: jedan igrač protiv dva robota
```

`?host&speed=0.5` ubrzava sve tajmere upola (korisno za probe).

Provera rasporeda na drugim veličinama ekrana: svaka proba sa `--require ./tests/audit-hook.cjs` prijavi ekran koji ne staje (širina, ili visina na telefonu u igri):

```bash
VIEW_PHONE=320x568 VIEW_HOST=1920x1080 node --require ./tests/audit-hook.cjs tests/play.cjs http://localhost:4180
```

Iste probe mogu da idu i **preko Firebase-a**, kroz lokalni emulator sa pravim pravilima baze (treba Java i `firebase-tools`):

```bash
npx firebase-tools emulators:start --only database --project demo-ludnica &
LUDNICA_NET=emu node tests/play.cjs http://localhost:4180
```

## Struktura

```
index.html          jedna stranica, sama prepozna da li je glavni ekran ili telefon
js/main.js          početna stranica i usmeravanje (?host / ?online / ?room=ABCD), nastavak sačuvane sobe
js/share.js         📸 slika rezultata žurke za deljenje
js/stats.js         🏅 medalje i lični rekordi (samo na telefonu)
js/usage.js         📊 anonimni brojač igranja (samo sajt ludnica.app)
js/sound.js         zvučni efekti i muzika
js/voice.js         🎙️ glas u online sobi (WebRTC)
js/voice-relay.js   📡 glas preko servera kad direktna veza ne uspe
js/turn-config.js   relej (TURN), ako se ikad podesi
js/net.js           mrežni sloj: Firebase ili lokalni (isti interfejs)
js/firebase-config.js  ovde ide Firebase config
js/host.js          glavni ekran: soba, igrači, poeni, kraj igre, zvuk
js/player.js        telefon: ulazak u sobu, prikaz, dodiri
js/games/index.js   spisak igara
js/games/reflex.js  ⚡ Refleks (logika za glavni ekran + prikaz za telefon)
js/games/bomb.js    💣 Bomba
js/games/chicken.js 🐔 Kukavica
js/games/clock.js   ⏱️ Unutrašnji sat
js/games/duel.js    🤠 Dvoboj
js/games/statue.js  🗿 Statua
js/games/rope.js    🪢 Konopac
js/games/sabotage.js 🕵️ Saboter
js/games/words.js   🔤 Najduža reč
js/games/liar.js    🤥 Lažov
js/games/sheep.js   🐑 Crna ovca
js/games/draw.js    🎨 Nacrtaj!
js/games/closest.js 🎯 Najbliži
js/games/who.js     👀 Ko bi pre?
js/games/imposter.js 🕵️‍♂️ Uljez
js/games/memory.js  🧠 Memorija
js/games/stopper.js 🎯 Zaustavi u okviru
js/games/rps.js     ✊ Kamen, papir, makaze
js/games/mole.js    🔨 Krtica
js/games/straws.js  🔥 Šibice
js/games/penalty.js ⚽ Penali
js/games/chairs.js  🪑 Muzičke stolice
js/games/squirt.js  🔫 Vodeni pištolj
js/games/motion.js  📳 zajednički senzori (mućkanje, trzaj, nagib)
js/games/fizz.js    🍾 Šampanjac
js/games/rodeo.js   🤠 Rodeo
js/games/fishing.js 🎣 Pecanje
js/games/potato.js  🥔 Vruć krompir
js/games/common.js  zajedničko: polja za kucanje, glasanje, odbrojavanje
js/wheel.js         🎡 Točak kazne
vendor/qrcode.js    qrcode-generator 1.4.4 (MIT)
vendor/firebase/    Firebase JS SDK 10.12.2, samo app + database (Apache-2.0)
database.rules.json pravila baze
```

Nova igra je novi fajl u `js/games/` sa istim funkcijama (`meta`, `start`, `onMessage`, `renderHost`, `renderPlayer`, `playerTap` i, po potrebi, `playerRelease`, `playerMove`, `playerSubmit` i `onPrivate`) i jedan red u `js/games/index.js`.

## Sledeće

1. Prva partija sa pravim telefonima.
2. Doterivanje na pravim telefonima: osetljivost Statue, nagib u Dvoboju, brzina Konopca.
3. Još igara?
