# Bamb∞x – suunnitteludokumentti

Nimi kirjoitetaan näkyvissä paikoissa **Bamb∞x** (kaksi o:ta äärettömyysmerkkinä) ja muualla **Bamboox**: tiedostonimissä, paketin nimessä ja STL:n ASCII-otsakkeessa. Aiempi nimi oli Tulostuspaja. Huom. nimi viittaa Bambu Labin tavaramerkkiin; arvioi riski ennen julkaisua.

**Bamb∞x** on selainpohjainen parametrinen työkalu 3D-tulostettavien kappaleiden tekemiseen. Tällä hetkellä siinä on yksi työkalu: **napsautuskannellinen kotelo**. Käyttäjä säätää mittoja liukusäätimillä tai raahaamalla mittoja esikatselussa, näkee tuloksen reaaliajassa 3D-esikatselussa ja vie mallin STL- tai 3MF-tiedostona tulostettavaksi (Bambu Labin tulostimet + Bambu Studio; oletuksena P2S).

Ensisijainen käyttäjä on projektin omistaja, mutta koodi ja käyttöliittymä rakennetaan niin, että työkalun voi myöhemmin julkaista muille ilman isoa refaktorointia. Työkaluja on tarkoitus tulla lisää, katso [Uuden työkalun lisääminen](#uuden-työkalun-lisääminen).

Sovellus alkoi maljakkogeneraattorina. Maljakkotyökalu on erotettu omaksi projektikseen **Maljakkogeneraattori**, eikä sitä ole enää tässä projektissa.

---

## Tekniikka

- **Vite + TypeScript** (strict mode)
- **Three.js** esikatseluun (OrbitControls, MeshStandardMaterial, ympäristövalo)
- Oma käyttöliittymä ilman UI-kirjastoa: säätimet, paneeli ja valikot ovat `src/ui/`-hakemistossa (ks. Käyttöliittymä)
- **Vitest** testeihin
- Ei taustapalvelinta. Kaikki laskenta selaimessa. Lopputulos on staattinen sivusto (`vite build` → `dist/`).

Komennot:

```bash
npm install
npm run dev      # kehityspalvelin
npm run build    # tuotantoversio dist/-hakemistoon
npm run test     # vitest
npm run lint     # eslint + tsc --noEmit
```

## Hakemistorakenne

```
src/
  main.ts              # käynnistys: kytkee paneelin, generaattorin, esikatselun, viennit ja tallennuksen
  app/
    analytics.ts       # nimetön kävijä- ja tapahtumalaskenta (Vercel Web Analytics)
    history.ts         # kumoa ja tee uudelleen: mallin aiemmat tilat
  library/
    names.ts           # kotelon nimi → tiedostonimi, päällekkäisten nimien numerointi
    store.ts           # tallennuspaikat: valittu kansio (File System Access) tai IndexedDB
    library.ts         # valitsee tallennuspaikan ja hoitaa kansion luvan
  box/
    params.ts          # BoxParams-tyyppi, BOX_SPEC (oletukset ja rajat), validateBoxParams
    geometry.ts        # kotelon generaattori (generateBox, resolveInnerSize)
    divider.ts         # väliseinäkappale: palkit ja niiden pursotus vesitiiviiksi verkoksi
    stamp.ts           # ∞-merkki: kaksi elliptistä rengasta kohokuviona
    text.ts            # kannen teksti: tekstirivi monikulmioiksi kirjaindatasta
    fontData.ts        # generoitu: Jost Medium -kirjasimen ääriviivat ja välistysparit
    engrave.ts         # muotojen upotus osan tasopintaan (kannen teksti)
    presets.ts         # valmiit mallit (korttipakka, paristot, Gridfinity-kokoinen rasia …)
  geometry/
    mesh.ts            # MeshData-tyyppi (positions + indices)
    analysis.ts        # tilavuus, rajauslaatikot, tulostusalueen tarkistus
    filament.ts        # filamentin halkaisija
    printTime.ts       # tulostusajan arvio
  export/
    stl.ts             # binääri-STL
    threemf.ts         # Bambu Studion 3MF-projekti
    zip.ts             # ZIP-pakkaus 3MF:ää varten
    design.ts          # mallin tallennus ja lataus JSON-tiedostona
    share.ts           # jakolinkki: kotelon asetukset osoitteen #-osassa
    plate.ts           # usean kotelon asettelu samalle alustalle
  filaments/
    packs/*.json       # valmistajien filamenttipaketit (yhteisön ylläpidettävissä)
  printer/
    types.ts           # Nozzle- ja Material-tyypit (Material = filamentin tunniste)
    filaments.ts       # filamenttirekisteri: Bambun omat, paketit, omat filamentit
    filamentSettings.ts # käytössä olevat paketit ja omat filamentit (localStorage)
    printers.ts        # tuetut tulostimet ja käytössä oleva tulostin (setPrinter)
    printerData.ts     # generoitu: tulostimet, suuttimet, Bambun filamentit, värit, yleiset pohjaprofiilit
    templates/<id>.json # generoitu: 3MF:n asetuspohjat, yksi tiedosto tulostinta kohden
  preview/
    scene.ts           # Three.js-scene, kamera, valot, lattiaruudukko, tulostusalueen kehys
    dimensions.ts      # mittaviivat ja -laput
    thumbnail.ts       # kirjaston esikatselukuvat (oma jaettu WebGL-renderöijä)
  ui/
    controls.ts        # säätimet: numero + liukusäädin, painikeryhmä, kytkin, valikko
    boxPanel.ts        # kotelon paneeli: osiot ja kentät BOX_SPECistä
    panelCommon.ts     # paneelien yhteinen rajapinta (Panel, FieldMessage)
    menuBar.ts         # ylävalikko ja pikanäppäimet
    libraryView.ts     # kirjasto: tallennettujen koteloiden ruudukko
    strings.ts         # tekstit valitulla kielellä + numeroiden muotoilun kieliasetus
    language.ts        # kielen valinta ja tallennus
    lang/fi.ts, en.ts  # tekstit kielittäin
scripts/
  gen-printer-data.py       # tuottaa printerData.ts:n
  gen-3mf-settings.py       # tuottaa templates/<id>.json-tiedostot
  gen-font-data.py          # tuottaa fontData.ts:n fonttitiedostosta
tests/
  box.test.ts          # kotelon verkko, mitat, napsautus, ruudukko, parametrit
  text.test.ts         # kannen teksti: kirjaindata, asettelu, upotuksen verkko
  design.test.ts       # tallennustiedosto
  presets.test.ts      # valmiit mallit ja alustan asettelu
  library.test.ts      # kumoamishistoria, kirjaston nimet, kotelon nimi tiedostossa
  stl.test.ts          # STL-koodaus
  threemf.test.ts      # ZIP, projektiasetukset, 3MF:n rakenne
  printer.test.ts      # tulostinten profiilidata ja tulostimen vaihto
  filaments.test.ts    # pakettitiedostot, rekisteri, omat filamentit
  estimates.test.ts    # tilavuus, tulostusalue, tulostusaika
  helpers.ts           # verkon topologiatarkistus
```

Generaattorit ja viennit (`src/box/`, `src/geometry/`, `src/export/`) ovat puhdasta TypeScriptiä ilman Three.js-riippuvuutta, jotta ne ovat testattavissa ja siirrettävissä Web Workeriin. Three.js:ää käytetään vain `preview/`-hakemistossa.

---

## Geometriamalli

Kaikki yksiköt ovat **millimetrejä**. Mallin koordinaatisto on **Z ylös** (kuten slicerissä). Three.js on Y ylös, joten muunnos tehdään vain esikatselussa, ei geometriassa eikä viennissä.

Generaattori palauttaa `MeshData`n: verteksit (`Float32Array`, xyz) ja kolmiot (`Uint32Array`). Kappale lepää tasolla z = 0.

### Kotelo (`src/box/geometry.ts`)

- Käyttäjä antaa **sisämitat** (leveys, syvyys, korkeus), kulman säteen, seinämän ja pohjan paksuuden, välyksen ja harjanteen syvyyden.
- Runko ja kansi syntyvät samalla tekniikalla: profiili (siirtymä, z) pyyhkäistään pyöristetyn suorakulmion ympäri (`sweepPart`). Jokainen profiilipiste on yksi verteksirengas, renkaat yhdistetään nelikulmioilla ja päät suljetaan viuhkalla. Boolean-operaatioita ei tarvita, ja verkko on aina vesitiivis.
- **Kulmien sileys:** kulmakaaren segmenttimäärä lasketaan uloimman pinnan säteestä niin, että yksittäinen viiste on enintään noin 0,3 mm (`cornerSegments`, 12–96 segmenttiä). Näin pyöristykset tulostuvat sileinä eivätkä monikulmioina.
- **Reunan pyöristys** (`edgeRadius`, oletus 1 mm): rungon pohjan alareuna ja kannen yläreuna, jotka molemmat ovat tulostettaessa levyä vasten. Täysi neljännesympyrä alkaisi vaakasuorana ylityksenä, joten kaari alkaa 45°:n kulmasta ja nousee pystysuoraksi (`roundedBottomEdge`): se näyttää pyöristetyltä ja tulostuu ilman tukia. Säde pienenee tarvittaessa, jotta se mahtuu seinään ja uran tai olakkeen alle. Arvo 0 jättää kaikki reunat teräviksi.
- **Sauma** (`seamGap`, oletus 0,5 mm, vain tasapintaisessa kotelossa): kannen helman ja rungon olakkeen väliin jäävä näkyvä rako. Helman pään ja olakkeen ulkoreunoissa on pieni 45°:n viiste (enintään 0,4 mm, vain kun `edgeRadius` > 0), joten sauma näyttää tarkoitukselliselta V-uralta.
- **Laatu ja pinta** (`quality`, `surface`, `src/printer/quality.ts`): vaikuttavat 3MF-vientiin. Hieno laatu asettaa kerroskorkeudeksi 30 % suuttimesta ja ulkoseinän nopeudeksi 80 mm/s. Karhea pinta kytkee Bambu Studion fuzzy skin -asetuksen ulkoseinille (`fuzzy_skin = external`) kolmella voimakkuudella (`fuzzySkin`): hienokarhea 0,1 mm, karhea 0,2 mm ja karkea 0,3 mm (Bambun oletus). Paksuus on tekstuurin syvyys ja määrää karheuden. Koska karhea pinta työntää myös kannen alle jäävää kaulaa ulospäin, geometria kasvattaa välystä ja harjannetta valitun paksuuden verran (`effectiveSnap`), jolloin sovitus ja napsautus säilyvät. Esikatselu näyttää karhean pinnan rakeisuutena (`PreviewScene.setGrain`: varjostin kallistaa pinnan normaalia soluittain, noin 0,4 ja 0,15 mm:n rakeilla, vain seinissä). Se on pelkkä varjostus: verkko ja STL pysyvät sileinä.
- **Napsautus:** kannen helman sisäpinnassa on harjanne (catch) lähellä helman vapaata päätä, ja rungon seinässä on koko ympärysmitan kiertävä ura, johon harjanne putoaa. Rungossa ei ole harjannetta. Kantta painettaessa harjanne kulkee uran yläpuolisen sileän seinän yli ja taivuttaa helmaa ulospäin määrän `snapDepth − clearance` (`layout.interference`): se on napsahdus. Harjanteet ovat vain kunkin suoran sivun keskimmäisellä 40 %:lla (kulmat eivät jousta), ja kaikki pinnat ovat 45°:n kulmassa, joten tukia ei tarvita. Rakenne ja lähtöarvot (välys 0,25 mm, helma vähintään 7 mm) noudattavat lähdettä https://mandarin3d.com/blog/snap-fit-lid-for-a-3d-printed-box. Harjanteen oletussyvyys on 0,45 mm: lähteen 0,5 mm oli testitulosteessa hieman tiukka ja 0,45 mm todettiin hyväksi.
- **Pyöreä kotelo:** kulman säde (`cornerRadius`, enintään 120 mm) saa olla puolet sisämitasta, jolloin kotelo on pyöreä (säde rajataan niin, että suoraa sivua jää 1 mm). Kun kummallakaan suoralla sivulla ei ole tilaa harjanteelle ja säde on vähintään 15 mm (`MIN_ARC_CATCH_RADIUS`), harjanteet tehdään kulmakaarille, yksi kunkin neljänneksen keskimmäiselle 40 %:lle (`arcLayout`, `Outline.arcWeights`), ja `layout.ridgeSides` on 4. Pienemmällä säteellä kaari on liian jäykkä: napsautusta ei tule ja käyttäjää varoitetaan (`BOX.warnings.noSnap`).
- **Sulkemisen helpotus ja välyksetön kiinni-asento** (ensimmäisen testitulosteen perusteella: napsautus oli tiukka, sulkeminen hankalaa ja suljetussa kotelossa noin 0,1 mm välystä pysty- ja vaakasuunnassa): (1) rungon reunan ulkosärmässä on viiste (`RIM_CHAMFER` 0,5 mm seinään, 0,85 mm korkea, vain kun kannessa on harjanne; reunaan jää vähintään 0,8 mm tasaista), joka ohjaa harjanteet reunan yli. (2) Harjanteen etupinta, joka kohtaa reunan suljettaessa, on loivempi kuin pitävä pinta (`CATCH_LEAD_SLOPE` 1,7 eli noin 30° seinästä; pitävä pinta on edelleen 45°), joten kansi menee kiinni pienemmällä voimalla kuin irtoaa. Pinta osoittaa tulostettaessa ylöspäin, joten se ei tarvitse tukea. Harjanne on siksi noin 1,4 mm korkea (0,45 mm:n syvyydellä). (3) Uran yläpuolinen vara on nolla (`GROOVE_HOLD_MARGIN`): kansi voi nousta vain välyksen verran ennen kuin harjanteen ja uran 45°:n pinnat kohtaavat, ja tulosteen hieman paksut pinnat vievät siitä suurimman osan, jolloin pinnat pitävät kannen alhaalla ja keskellä. Toinen testituloste vahvisti nämä muutokset yhdessä 0,45 mm:n harjanteen kanssa.
- **Ruudukko** (`gridSnap`, `gridSize`, oletus 10 mm): kun asetus on päällä, sisätila kasvaa sen verran, että suljetun kotelon ulkomitat (leveys, syvyys, korkeus) ovat ruudukon monikertoja (`resolveInnerSize`). Mitat pyöristyvät aina ylöspäin, joten pyydetty sisätila mahtuu aina. Näin erikokoiset kotelot sopivat vierekkäin ja päällekkäin.
- **Ura ja harjanteen mitoitus:** ura on 0,2 mm syvempi kuin harjanne ulottuu siihen, ja seinää jää uran taakse vähintään 0,4 mm. Jos seinä on liian ohut, harjannetta pienennetään (`layout.catchDepth`) ja käyttäjää varoitetaan. Helman taivutusvenymä arvioidaan ulokepalkkina kannen levystä harjanteeseen: `1,5 · seinämä · interference / varsi²` (`layout.strain`). Varoitusraja on 3 % PLA:lle ja 4,5 % PETG:lle; rajat ovat varovaisia nyrkkisääntöjä, eivät mitattuja.
- **Kannen korkeus** (`lidHeight`): toivottu kannen kokonaiskorkeus. 0 tai napsautukselle liian matala arvo tarkoittaa matalinta mahdollista (`skirtHeight`). Korkeampi kansi pidentää helmaa harjanteen alapuolelta; rungosta jää aina vähintään 2 mm näkyviin. Tulostusasettelussa kannen korkeusmitta on raahattava.
- **Kannen sisätila** (`lidHeadroom`): rungon reuna on tämän verran matalammalla ja kannen helma saman verran pidempi, jolloin sisältö nousee avoimen rungon reunan yli (esim. pystyssä seisovat ruuvauskärjet) ja korkea kansi peittää sen. Suljetun kotelon koko, sisätila ja napsautus eivät muutu: helma ulottuu rungon päälle saman matkan kuin ennenkin (`skirt`), ja sen koko pituus on `lidSkirt = skirt + headroom`. Kansi ei tällöin lepää rungon reunalla; tasapintaisessa kotelossa se pysähtyy olakkeeseen, muuten sitä pitää paikallaan napsautus. Rungolle jää aina vähintään 8 mm sisäkorkeutta (`MIN_RIM_INNER`), ja `layout.lidHeadroom` kertoo toteutuneen arvon. Runkoon kiinteät väliseinät päättyvät viimeistään rungon reunaan; irtokappale voi olla korkeampi.
- **Mittojen raahaus ja ruudukko:** raahaus liikuttaa suljetun kotelon ulkomittaa (`draggedSizeValue`), joten se toimii samoin sisä- ja ulkomittatilassa ja etenee ruudukon askelin, kun ruudukko on päällä.
- **Annetut mitat** (`dimensionMode`: `inner` | `outer`): leveys, syvyys ja korkeus (`innerWidth`, `innerDepth`, `innerHeight`) tarkoittavat joko sisätilaa tai suljetun kotelon ulkomittoja. Avaimet säilyttävät nimensä, jotta vanhat tallennukset aukeavat. `resolveInnerSize` laskee toteutuvan sisätilan molemmissa tiloissa; sisätila ei koskaan alita rakennettavaa minimiä (5 × 5 × 10 mm). Tilan vaihto muuntaa arvot niin, että kotelo pysyy samana (`convertDimensions` `main.ts`:ssä).
- **Paksuussuositus** (`src/box/recommend.ts`): sivuseinä kokonaisina viivoina (3 / 4 / 5 viivaa, kun suurin ulkomitta on alle 60 / enintään 150 / yli 150 mm) ja pohja sekä kansi kokonaisina kerroksina (tavoite 1,0 / 1,2 / 1,6 mm, vähintään 4 kerrosta). Tasapintaisessa kotelossa yksi viiva vähemmän, vähintään 3. Suositus näkyy vihjeenä seinämän ja pohjan säätimien alla, ja sen saa käyttöön vihjeen Käytä-napista.
- **∞-merkki** (`stamp`, oletus päällä; `src/box/stamp.ts`): pieni kohokuvioitu äärettömyysmerkki kannen sisäpinnassa, eli tekijän merkki, joka näkyy kotelon avatessa eikä ole kenenkään tiellä. Merkki on kaksi elliptistä rengasta, jotka menevät keskellä päällekkäin (nimen kaksi o:ta): leveys 12 mm, viiva 0,9 mm, korkeus 0,4 mm eli pari kerrosta, mikä on vähemmän kuin väliseinien 0,5 mm:n pääntila. Renkaat ovat omia suljettuja kuoriaan, jotka uppoavat 0,2 mm pintaan (sama tekniikka kuin kiinteissä väliseinissä). Sormireiän kanssa merkki siirtyy reiän ja kannen takaseinän väliin; pienessä kannessa se pienenee (vähintään 60 %) ja jää pois, jos tilaa ei ole. Kannettomassa rasiassa merkki on pohjassa, paitsi jos siellä on väliseinät. `layout.stamp` kertoo, tehtiinkö merkki.
- **Teksti kannessa** (`lidText`, enintään 40 merkkiä; `src/box/text.ts`, `src/box/engrave.ts`): yksi tekstirivi upotettuna kannen yläpintaan. Kansi tulostetaan ylösalaisin yläpinta levyä vasten, joten kohoteksti ei tulostuisi; upotus tulostuu ilman tukia (kirjainten yli tehdään lyhyt silta). Kirjasin on Jost Medium. Kirjainten ääriviivat on muunnettu kerran monikulmioiksi (`fontData.ts`, skripti `scripts/gen-font-data.py`, vaatii fontToolsin ja fonttitiedoston; lisenssi `licenses/Jost-OFL.txt`), joten sovellus ei tarvitse fonttitiedostoa eikä fonttikirjastoa. Mukana ovat ASCII, Latin-1 ja muutama lisämerkki sekä fontin välistysparit; © ja ® puuttuvat, koska niissä on muoto reiän sisällä. **Koko määräytyy kannesta:** teksti on enintään 85 % käytettävästä leveydestä ja isot kirjaimet enintään 28 % kannen syvyydestä, ja sitä pienennetään, kunnes sen kulmat mahtuvat pyöristettyjen kulmien sisään (`TEXT_WIDTH_SHARE`, `TEXT_CAP_SHARE`). **Pystytasaus** on isojen kirjainten keskilinjan mukaan (peruslinjan ja versaalikorkeuden puoliväli), tai pienten kirjainten keskilinjan (x-korkeuden puoliväli), jos tekstissä on pieniä kirjaimia mutta ei isoja kirjaimia eikä numeroita (`middleLine`, `TextOutline.middle`, `textReach`). Keskitys ei siis seuraa musteen rajauslaatikkoa: peruslinjan alle ulottuva häntä (J, g, pilkku) roikkuu alaspäin eikä nosta koko sanaa, ja sama sana on aina samalla korkeudella. Teksti pysyy 1,5 mm sisätilan ääriviivan sisäpuolella, ja sormireiän kanssa se on reiän ja etureunan välissä. Alle 5 mm:n em-koolla (viiva alle 0,6 mm) tekstiä ei tehdä ja käyttäjää varoitetaan; merkit, joita kirjasimessa ei ole, jäävät pois ja niistä varoitetaan. Syvyys on 0,4 mm eli kaksi kerrosta, ohuessa kannessa vähemmän (alle puolet levyn paksuudesta). **Verkko:** kannen ensimmäinen pinta ei ole viuhka, vaan kaista renkaasta sisempään silmukkaan (ääriviiva ilman suorien sivujen välipisteitä, jotta kolme pistettä ei ole samalla suoralla) ja sen sisällä rajoitettu Delaunay-kolmiointi kirjainten ympäri (`cdt2d`, tarkat predikaatit; samalla kutsulla syntyvät kirjainten sisään jäävät saarekkeet, kuten o:n keskusta). Jokaisella kirjaimella on seinät ja oma pohja, ja kaikki jakavat verteksit, joten kansi on edelleen yksi vesitiivis kuori ilman boolean-operaatioita. Kolmioinnin pinta-ala tarkistetaan; jos se ei täsmää, kansi tehdään ilman tekstiä (`layout.lidText`). Tulostusasettelussa teksti on peilikuva, koska pintaa katsotaan alhaalta; esikatselun kannen kääntö (kierto Y-akselin ympäri) tuo sen oikein päin. **Esikatselu** piirtää kirjainten pohjat ja seinät tummempina (`MeshData.shaded`, `flatGeometry`: verteksikohtainen sävy), koska suoraan ylhäältä upotus ei muuten erotu; sävy ei vaikuta vientiin. Teksti on kotelokohtainen eikä tallennu oletuksiin.
- **Kanneton kotelo** (`lid = false`): pelkkä avoin rasia. Runko on silloin sileäseinäinen: ei uraa eikä tasapintaisen kannen olaketta, vaikka kannen asetukset olisivat mitä tahansa. Ulkomitat, ruudukko ja ulkomittatila lasketaan rungosta (`boxOverhead`), `layout.hasLid` on epätosi, `layout.closed` on rungon koko ja `layout.lid` nollia. Kappaleita on yksi (tai kaksi väliseinien kanssa), ja napsautuksen varoitukset ja tiedot jäävät pois.
- **Sormireikä** (`fingerHole`, `fingerHoleDiameter`, oletus 20 mm): pyöreä reikä kannen levyn keskellä, josta kannen saa vedettyä auki. `sweepPart` saa valinnaisen reiän (`PlateHole`): levyn kaksi pintaa eivät silloin sulkeudu viuhkalla keskipisteeseen, vaan ovat kaistoja renkaan ja reiän välillä, ja reiän seinä yhdistää ne. Reiällä on oma, tiheämpi ympyränsä (enintään 0,5 mm:n särmät), koska ulkorenkaassa on suorilla sivuilla vain muutama piste; kaista ommellaan kiertämällä molempia kehiä kulman mukaan. Molemmissa reunoissa on pieni 45°:n viiste (enintään 0,6 mm, 35 % levyn paksuudesta), joka tulostuu ilman tukia myös alustaa vasten. Reikä pienenee, jos kansi on pieni (levyä jää 3 mm reunaan), ja jää pois alle 6 mm:n halkaisijalla; `layout.fingerHole` kertoo toteutuneen halkaisijan.
- **Tasainen ulkopinta** (`flushLid`): kannen ulkomitat ovat samat kuin rungon. Rungon seinämä on kannen alapuolella paksuudeltaan `2 · wall + clearance`, ja sen yläosassa on kannen helman syvyinen sisennys (olake). Sisätila, suljetun kotelon ulkomitat ja napsautus pysyvät samoina kuin ilman valintaa.
- **Väliseinät** (`src/box/divider.ts`; kytkin `dividers`, oletus pois; `dividerColumns`, `dividerRows`, oletus 2 × 2): sisätilan lokeroihin jakava irtokappale, joka tulostetaan omana kappaleenaan ja lasketaan rungon sisään. Ylhäältä katsottuna kappale on joukko päällekkäisiä suorakulmaisia palkkeja (`dividerBars`). Palkkien reunat jakavat tason ruudukoksi, ruutu on umpinainen, jos se on jonkin palkin sisällä, ja verkko on umpinaisten ruutujen pursotus (`extrudeBars`): jokainen verteksi on ruudukon piste, jonka kaikki naapurit jakavat, joten verkko on vesitiivis ilman boolean-operaatioita. Tasajaossa lokerot ovat sisämitoiltaan yhtä suuria (`wallCentres`: seinien paksuus vähennetään pituudesta ennen jakoa; seinien keskikohtien tasaväli tekisi reunalokeroista keskimmäisiä leveämmät). Seinät päättyvät välyksen (`dividerClearance`, oletus 0,3 mm; karhea pinta lisää siihen tekstuurin paksuuden) päähän rungon seinästä, myös pyöristetyn kulman kohdalla. Jos seiniä on vain yhteen suuntaan, ne olisivat irtolautoja, joten niiden päihin tulee rungon seinää myöten kulkeva kisko, joka sitoo ne yhdeksi kappaleeksi; yksittäinen seinä saa jalat ja seisoo I-kirjaimen muotoisena. Korkeus (`dividerHeight`) on oletuksena sisätilan korkeus miinus 0,5 mm, jotta kansi ei nojaa väliseiniin. `layout.divider` kertoo kappaleen koon, seinien paikat ja kapeimman lokeron sisämitat; alle 5 mm:n lokerosta varoitetaan.
- **Kiinteät väliseinät** (`dividerFixed`): seinät ovat osa runkoa eivätkä irtokappale. Ne tehdään samoista palkeista, mutta ilman kiskoja ja niin, että ne ulottuvat 0,2 mm rungon seinän ja pohjan sisään (`FIXED_OVERLAP`). Rungon verkossa on silloin kaksi suljettua kuorta, jotka menevät päällekkäin mutta eivät jaa verteksejä (`joinBuffers`): verkko pysyy vesitiiviinä, ja viipalointiohjelma yhdistää saman kappaleen päällekkäiset kuoret yhdeksi umpinaiseksi (varmistettu Bambu Studiolla: muovin määrä kasvaa seinien verran, ei korjausvaroituksia). Erillistä kappaletta, välystä ja takariviä ei ole; kahvat ja lokeromitat piirretään rungon päälle (`dividerPlace`).
- **Erikokoiset lokerot** (`dividerColumnSplits`, `dividerRowSplits`): seinien paikat osuuksina sisätilan leveydestä tai syvyydestä (0–1), yksi luku seinää kohden. Kun lukuja on yhtä monta kuin seiniä, seinät ovat niissä (`placeWalls`); muuten jako on tasainen. Osuudet säilyttävät jaon suhteet, kun kotelon kokoa muutetaan. Generaattori pitää jokaisen lokeron vähintään 3 mm:n levyisenä riippumatta siitä, mitä pyydetään. Seinää siirretään esikatselussa: jokaisen seinän päällä on ↔-kahva (`WallHandle`, `buildDimensions`), ja raahaus kulkee samaa reittiä kuin mittojen raahaus (`DimensionDrag.wall`, `dragWall` `main.ts`:ssä). Seinä asettuu niin, että sen viereinen lokero (akselin alun puolella) on tasamittainen (`snapWall`): väliseinien oman ruudukon askelin (`dividerGridSnap`, oletus päällä; `dividerGridSize`, oletus 1 mm), muuten puolen millimetrin askelin. Ruudukko on kotelon ruudukosta erillinen, koska lokeroissa tarvitaan hienompaa jakoa. Jokaisen lokeron sisämitta näkyy kappaleen päällä kahvojen välissä (`compartmentNotes`, `DimensionNote`): leveydet etureunassa ja syvyydet vasemmassa reunassa. Nämä laput ovat pelkkiä mittoja eivätkä raahattavissa, ja ne jätetään pois suunnassa, jossa kapein lokero on alle 12 mm, koska ne kasautuisivat kahvojen päälle. Lokeromäärän muutos palauttaa tasajaon, ja Tasaa-nappi osion vihjeessä tekee saman käsin. Listat ovat `BOX_SPEC`in tyyppiä `numbers`, jota paneeli ei näytä.
- **Asettelu:** kansi tulostetaan ylösalaisin rungon vieressä, ja väliseinäkappale niiden edessä (−Y, katsojan puolella), jolloin alustaa käytetään molempiin suuntiin eivätkä kappaleen kahvat ja lokeromitat jää kotelon taakse; koko asettelu keskitetään origoon (`assembly.rowY`, `assembly.divider`). Kaikki ovat samassa verkossa erillisinä kappaleina. `generateBox(params, 'closed')` tuottaa saman kotelon kansi paikallaan; sitä käytetään vain esikatselussa.
- `generateBox` palauttaa verkon lisäksi osien rajauslaatikot (`parts`, mittaviivoja varten), mitat ja napsautuksen tiedot (`layout`) sekä muovin tilavuuden (`volumeMm3`).

Verkon vaatimukset, jotka testataan (`tests/box.test.ts`, `inspectTopology`):

- **Vesitiivis (manifold):** jokainen reuna kuuluu täsmälleen kahteen kolmioon.
- **Yhtenäinen kierto:** kaikki kolmiot vastapäivään ulkoa katsottuna, eli normaalit osoittavat ulos.
- **Positiivinen tilavuus** (divergenssilauseella, `meshVolume`).
- Ei NaN- tai Infinity-arvoja eikä nollapinta-alaisia kolmioita.

### Mitat ja arviot

- **Tulostusalue:** oletuksena Bambu Lab P2S (256 × 256 × 256 mm), säädettävissä. Tarkistus (`fitsBuildVolume`) tehdään aina tulostusasettelun rajauslaatikolle. Jos malli ei mahdu, näytetään varoitus, ja esikatselun tulostusalueen kehys muuttuu punaiseksi.
- **Filamenttiarvio:** grammat, metrit ja hinta lasketaan muovin tilavuudesta (ohuet seinämät ja pohjat tulostuvat umpinaisina), materiaalin tiheydestä ja kilohinnasta.
- **Tulostusaika** (`geometry/printTime.ts`, `estimateSolidPrintTime`): koko tilavuus pursotetaan kiinteällä osuudella seinänopeudesta, jota rajoittaa materiaalin maksimivirtaus; lisäksi kerroksen minimiaika, liikkeiden lisä ja tulostimen valmisteluaika. Arvio on karkea. Slicerin luku on aina lopullinen.

---

## Parametrit (`src/box/params.ts`)

Kaikki parametrit ovat yhdessä tyypitetyssä `BoxParams`-objektissa. Jokaisella parametrilla on oletusarvo, min, max ja step yhdessä paikassa (`BOX_SPEC`), ja paneeli generoidaan tästä määrittelystä. Älä kovakoodaa rajoja käyttöliittymään.

Ryhmät:

- **Sisämitat** (`size`): `innerWidth`, `innerDepth`, `innerHeight` (10–240 mm), `cornerRadius` (0,5–120 mm), `gridSnap`, `gridSize`.
- **Seinämät** (`walls`): `wall`, `floor` (pohja ja kansi), `stamp`, `lid` (kytkin, oletus päällä), `lidHeadroom`, `flushLid`, `lidText` (vapaa teksti, `BOX_SPEC`in tyyppi `text`), `fingerHole`, `fingerHoleDiameter`.
- **Napsautuslukitus** (`snap`): `clearance`, `snapDepth`.
- **Väliseinät** (`dividers`): kytkin `dividers` (pois päältä muut kentät ovat piilossa ja arvot säilyvät; ennen kytkintä tallennettu malli saa sen päälle, jos lokeroita on yli yksi), `dividerColumns`, `dividerRows` (1–8), `dividerGridSnap`, `dividerGridSize`, `dividerWall`, `dividerHeight` (0 = sisätilan korkuinen), `dividerClearance`. Kytkin, lokeroiden määrä ja väliseinän korkeus ovat kotelokohtaisia eivätkä tallennu oletuksiin.
- **Tulostus ja filamentti** (`print`): `material`, `quality`, `surface`, `layerHeight`, `filamentDensity`, `filamentPrice`. Suutin ja tulostusalue ovat asetuksissa, eivät mallin parametreissa.

Validointi tehdään yhdessä funktiossa (`validateBoxParams`), joka palauttaa korjatut arvot ja listan korjatuista avaimista. Generaattori ei koskaan heitä poikkeusta virheellisistä parametreista.

Suuttimen valinta asettaa kerroskorkeuden; materiaalin valinta asettaa tiheyden ja kilohinnan (`applyProfileDefaults` `main.ts`:ssä). Arvoja voi säätää sen jälkeen käsin.

---

## Esikatselu

- Kamera kiertää kappaletta (OrbitControls), ja kappale on lattiaruudukon päällä (10 mm ruudut). Verkko piirretään tasavarjostettuna (`PreviewScene.setMesh`).
- **Filamentin väri:** värinapit ovat paneelissa heti materiaalivalinnan alla (ryhmä "Tulostus ja filamentti"). Värit ovat Bambun virallisesta listasta (`filaments_color_codes.json` Bambu Studion profiileissa) ja tulevat `printerData.ts`:ään skriptillä `gen-printer-data.py`. Väri näkyy esikatselussa ja menee 3MF-vientiin filamentin väriksi; valinta muistetaan filamenttikohtaisesti localStoragessa. Pinnan kiilto vaihtelee filamentin mukaan (`Filament.roughness`, `PreviewScene.setFilament`).
- **Läpikuultavat värit:** Bambun värilistassa läpikuultavilla väreillä on alfa-arvo (esim. `#FF911A80` = 50 %, Clear = 0 %), ja skripti tallentaa sen väriin (`FilamentColor.alpha`). Esikatselu ja kirjaston kuvat piirtävät tällaisen värin läpikuultavana (`wallOpacity`): alfa kuvaa 1,2 mm:n seinää, ja paksumpi seinä on umpinaisempi Beer–Lambertin lain mukaan (kaksinkertainen seinä päästää läpi neliön siitä, minkä yksi päästää). Tulos rajataan välille 0,18–0,92, jotta muoto pysyy luettavana. Vertailupaksuus 1,2 mm on tämän sovelluksen oletus, ei Bambun ilmoittama. Paketin tai oman filamentin `finish: 'translucent'` antaa saman 50 %:n lähtöarvon.
- **Mittaviivat** (`preview/dimensions.ts`, valinta "Näytä mitat"): leveys, syvyys ja korkeus piirretään kappaleen viereen tekstilapuilla, jotka pysyvät ruudulla samankokoisina zoomista riippumatta. Mitat näytetään jokaiselle kappaleelle erikseen: leveys kappaleen edessä alustan tasossa, syvyys ja korkeus sivulla.
- **Mittojen raahaus:** mittalapusta vetämällä mitta muuttuu (`PreviewScene.onDimensionDrag`, käsittely `handleDimensionDrag` `main.ts`:ssä). Leveys, syvyys ja korkeus muuttavat sisämittoja yksi yhteen. Arvot pyöristyvät parametrin askeleeseen ja pysyvät sen rajoissa. Tulostusasettelussa kannen korkeusmitta asettaa kannen korkeuden ja väliseinäkappaleen korkeusmitta väliseinän korkeuden.
- **Näytä suljettuna:** näyttää kannen rungon päällä ja suljetun kotelon ulkomitat. Näkymä on vain katselua varten: mitat, tulostusalueen tarkistus ja viennit käyttävät aina tulostusasettelua.
- **Rautalanka** (`PreviewScene.setWireframe`, Näytä-valikko): malli piirretään reunaviivoina himmeän, läpikuultavan pinnan päällä, jolloin sisäpuoli (väliseinät, napsautusharjanteet, ∞-merkki) näkyy seinien läpi. Viivat ovat vain ne reunat, joissa pinta kääntyy yli 20° (`EdgesGeometry`), eivät pyöristysten jokainen kolmio; siksi pyöristetyissä pystykulmissa ei ole viivaa. Valinta koskee vain esikatselua eikä tallennu.
- **Tulostusalueen kehys** (`setBuildVolume`): sininen, kun malli mahtuu, punainen, kun ei.
- Parametrin muutos generoi esikatselun uudelleen, kun säädin liikkuu (`requestAnimationFrame`-pohjainen kuristus). Jos generointi kestää yli 30 ms, siirrä se Web Workeriin.

## Vienti

- **Binääri-STL** (`export/stl.ts`): Z ylös, millimetreinä, verkko täsmälleen sellaisena kuin generaattori sen tuottaa (runko ja kansi vierekkäin, pohja kohdassa z = 0).
- **3MF** (`export/threemf.ts`): Bambu Studion projektitiedosto, katso alla.
- Tiedostonimi tulee kotelon nimestä tai nimettömällä sisämitoista (`boxFileBase`), esim. `box_60x40x30.stl`.
- Vientinappien alla on lyhyt ohje (`BOX.hint3mf`, `BOX.exportHint`).

## Bambu Labin tulostimet

- **Tuetut tulostimet** (`src/printer/printers.ts`, `PRINTER_IDS`): P2S (oletus), P1S, P1P, X1 Carbon, X1, X1E, A1, A1 mini, A2L ja H2S, eli Bambun yksisuuttimiset mallit. Kaksisuuttimiset (H2D, H2C, X2D) ja H3C puuttuvat: H3C:n projekti ei viipaloidu ilman tietoa asennetuista suuttimista. Malli valitaan asetusten Tulostin-välilehdeltä (`MachineSettings.printer`); vaihto tuo mallin tulostusalueen ja suuttimen tavallisen kerroskorkeuden. Ennen valintaa tallennetut asetukset ovat P2S.
- **Käytössä oleva tulostin** on moduulin tila (`setPrinter`, `currentPrinter`). `PRINTER` ja `NOZZLES` ovat eläviä sidoksia, jotka osoittavat aina valittuun malliin, ja filamenttirekisteri rakentuu uudelleen vaihdon yhteydessä (`onPrinterChange`): profiilinimet ja virtausrajat ovat tulostinkohtaisia. Filamentin tulostimesta riippumattomat tiedot (nimi, tiheys, listahinta, värit) ovat datassa kerran (`PRINTER_DATA.materials`), tulostinkohtaiset `PRINTER_DATA.printers[id]`:ssä. Filamentti, jolle valitulla tulostimella ei ole profiilia, on edelleen kelvollinen mallissa, mutta sitä ei tarjota (`onPrinter`), ja 3MF-vienti ei ole käytössä.
- **Asetuspohjat ladataan tulostinkohtaisesti:** `main.ts` hakee vain valitun mallin tiedoston (`import.meta.glob`, noin 250–430 kt pakkaamattomana), joten muiden mallien pohjat eivät kuormita selainta.
- Alla olevat kohdat on kirjoitettu P2S:n esimerkein; sama koskee jokaista mallia.

- **Profiilidata** (`src/printer/printerData.ts`, käyttö `src/printer/printers.ts` ja `filaments.ts`): suuttimet (0,2 / 0,4 / 0,6 / 0,8 mm), kaikki Bambun filamentit, joilla on P2S-profiili (42 kpl; tukimateriaalit ja PVA jätetään pois, `EXCLUDED`), niiden viralliset värit sekä yleiset pohjaprofiilit. Tiedosto generoidaan Bambu Studion järjestelmäprofiileista komennolla `python3 scripts/gen-printer-data.py`, joka löytää filamentit itse ja muodostaa tunnisteen nimestä (`material_key`: "Bambu PLA Silk+" → `plaSilkPlus`). Älä muokkaa käsin.
- **Filamenttirekisteri** (`src/printer/filaments.ts`): kaikki filamentit yhdessä muodossa (`Filament`), kolmesta lähteestä. (1) **Bambun omat** (`printerData.ts`:n `materials`, paketti `bambu`): täysi Bambu Studion profiili, tunnisteena vanha lyhyt avain (`plaBasic`), jotta vanhat tallennukset aukeavat. (2) **Paketit** `src/filaments/packs/<valmistaja>.json`: tunniste `<paketti>/<id>`. (3) **Omat filamentit** asetuksista: tunniste `custom/<id>`. Mallin `material` on tämä tunniste; tuntematon tunniste (poistettu oma filamentti) korjautuu oletukseksi. Kaikki tunnetut tunnisteet kelpaavat mallissa, vaikka paketti olisi pois käytöstä; paneeli tarjoaa vain asetuksissa ruksatut ja omat filamentit (`offeredFilaments`).
- **Muiden valmistajien paketit ovat toistaiseksi piilossa** (`SHOW_OTHER_VENDORS = false`, `VISIBLE_PACKS`), koska työkalu kohdistetaan aluksi Bambun käyttäjille. Pakettitiedostot ja niiden testit ovat tallella, ja pakettia käyttävä malli aukeaa edelleen; paketit eivät vain näy asetuksissa eivätkä materiaalivalikossa. Omat filamentit toimivat kuten ennen.
- **Paketin muoto:** `{ id, vendor, note?, filaments: [{ id, name, base, pricePerKg, density?, nozzleTempC?, bedTempC?, maxFlow?, finish?, colors: [{ name, hex }] }] }`. `base` on yksi Bambu Studion yleisistä profiileista (`pla`, `plaHighSpeed`, `plaSilk`, `plaCF`, `petg`, `petgCF`, `abs`, `asa`, `tpu`; `printerData.ts`:n `generics`), ja puuttuvat arvot tulevat siitä. `maxFlow` on 0,4 mm:n suuttimelle; muille suuttimille se skaalataan pohjaprofiilin suhteessa. `finish` (`glossy` | `silk` | `normal` | `matte`) vaikuttaa vain esikatselun kiiltoon. `parsePack` tarkistaa tiedoston ja kertoo virheen; virheellinen paketti jää pois, ja testi (`tests/filaments.test.ts`) käy kaikki pakettitiedostot läpi. Uusi paketti = uusi JSON-tiedosto hakemistoon, muuta ei tarvita (`import.meta.glob`).
- **Vienti muille merkeille:** paketin tai oma filamentti viedään 3MF:ään yleisenä profiilina (esim. "Generic PETG @BBL P2S", mallipohjan avain `generic:<base>`), jonka päälle kirjoitetaan valmistaja, tiheys, hinta, suuttimen lämpötila, teksturoidun ja sileän PEI-levyn lämpötila sekä maksimivirtaus (`filamentOverrides`, `FilamentExport`). Muutetut avaimet luetellaan `different_settings_to_system`-kentän kohdassa 1, joten Bambu Studio näyttää profiilin muokattuna. Valittu väri menee kaikilla filamenteilla avaimeen `filament_colour`.
- **Uusi Bambun filamentti** tulee mukaan itsestään, kun molemmat skriptit ajetaan Bambu Studion päivityksen jälkeen. Esikatselun kiilto päätellään nimestä (`roughnessFromName`), poikkeukset ovat `BAMBU_ROUGHNESS`-taulukossa. Uusi yleinen pohjaprofiili lisätään skriptin `GENERICS`-listaan.
- Kaikilla filamenteilla ei ole profiilia joka suuttimelle (esim. PLA-CF ja PLA Wood eivät tue 0,2 mm:ä, TPU 85A vain 0,6 ja 0,8 mm): sovellus varoittaa, eikä 3MF-vienti ole käytössä sillä yhdistelmällä (`supportsNozzle`, `UnsupportedCombinationError`).
- **Arviot:** filamentti ja tulostusaika käyttävät profiilin viivan leveyttä, seinänopeutta, materiaalin maksimivirtausta ja kerroksen minimiaikaa sekä tulostimen valmisteluaikaa.
- **3MF-vienti** (`export/threemf.ts`, `export/zip.ts`): projektitiedosto, jossa on verkko ja täysi `project_settings.config`. Asetuspohjat (`src/printer/templates/<id>.json`) generoidaan Bambu Studion komentorivillä: `python3 scripts/gen-3mf-settings.py`. Sovellus valitsee tulostimen, suuttimen ja filamentin pohjista (`buildProjectSettings`) ja muuttaa itse vain kerroskorkeutta ja sauman paikkaa (`processOverrides`). Kerrossauma eli kohta, jossa ulkoseinän kierros alkaa ja päättyy, on aina takana (`seam_position = back`): Bambun oletus `aligned` vie sen kulmaan, eikä pyöristetty kulma piilota sitä. Ulkopinnan saumaa ei voi siirtää sisäpinnalle, koska ulkopinnan kierros alkaa aina ulkopinnalta. Viipaloinnista tarkistettu, että rungon ja kannen ulkokierrokset alkavat takaseinästä; liukusauma (`seam_slope_type`) ei komentorivin viipaloinnissa muuttanut G-koodia, joten sitä ei käytetä. Viennin syöte on `PrintJob` (suutin, materiaali, kerroskorkeus, tulostusalustan koko); kappale sijoitetaan alustan keskelle.
- **Erilliset kappaleet:** runko, kansi ja mahdollinen väliseinäkappale viedään 3MF:ään erillisinä kappaleina (`BoxResult.pieces`, `ModelPart`), jotta ne voi Bambu Studiossa siirtää, värittää tai tulostaa erikseen. Rakenne noudattaa Bambu Studion omaa: verkon id on pariton ja sitä käärivän kappaleen id seuraava parillinen, verkko on tallennettu keskitettynä ja `component`-muunnos palauttaa sen paikalleen. STL-vienti sisältää edelleen molemmat osat yhdessä tiedostossa.
- Asetuspohjat on tehty Bambu Studion versiolla 02.09.01.70. Aja molemmat skriptit uudelleen Bambu Studion päivityksen jälkeen. `gen-3mf-settings.py` vaatii asennetun Bambu Studion ja ajaa neljä tulostinta rinnakkain (kaikki mallit noin viidessä minuutissa); yksittäisen mallin saa antamalla sen tunnisteen argumenttina.
- Tarkistus: sovelluksen tuottama 3MF avataan ja viipaloidaan komentorivillä (`BambuStudio --slice 1 --export-3mf out.3mf --outputdir <dir> <tiedosto.3mf>`). Bambu Studion komentorivin tulostiedosto `result.json` on `.gitignore`ssa, jos sellainen jää projektin juureen.
- **Lisenssi:** koko sovellus on julkaistu **AGPL-3.0**-lisenssillä (`LICENSE`), koska asetuspohjat sisältävät Bambu Studion AGPL-lisensoitua sisältöä. Tietoja-ikkunassa on lisenssi ja linkki lähdekoodiin (`ABOUT.sourceUrl`); pidä linkki ajan tasalla, sillä AGPL edellyttää lähdekoodin tarjoamista verkkokäyttäjille.

## Seuranta ja yksityisyys

- `app/analytics.ts` lataa Vercel Web Analyticsin skriptin vain tuotantoversiossa (`import.meta.env.PROD`) ja laskee sivunäytöt sekä nimetyt tapahtumat `export_3mf`, `export_stl`, `save_library`, `save_file`, `export_plate`, `share_link` ja `open_preset` (`track`). Tapahtumasta lähtee vain nimi: ei mittoja, nimiä, filamentteja eikä muuta mallin sisältöä. Evästeitä ei käytetä. Uusi tapahtuma lisätään `AnalyticsEvent`-tyyppiin.
- Tietoja-ikkunan yksityisyysteksti (`ABOUT.privacy`) kertoo tämän käyttäjälle. Jos laskentaan lisätään jotain, päivitä teksti samassa muutoksessa.
- Web Analytics on kytketty päälle Vercelin projektissa `bamboox`.

## Käyttöliittymä

Tavoite on viimeistelty, julkaisukelpoinen työkalu. Käyttöliittymä on tehty itse selaimen omilla lomake-elementeillä, joten näppäimistökäyttö ja ruudunlukijat toimivat ilman erillistä koodia. Älä tuo UI-kirjastoa.

- **Rakenne** (`index.html`): ylävalikko (`#topbar`), 3D-näkymä (`#viewport`) ja sivupalkki, jossa on vieritettävä paneeli (`#panel-scroll`) ja aina näkyvä alapalkki (`#summary`).
- **Logo** (`ui/wordmark.ts`, `createWordmark`): nimi isoin kirjaimin geometrisella fontilla (Futura / Avenir Next / Century Gothic), ja o:t ovat itse piirretty, kirjainten korkuinen äärettömyysmerkki (SVG). Käytössä yläpalkissa ja Tietoja-ikkunassa; ruudunlukija saa nimen tekstinä.
- **Ylävalikko** (`ui/menuBar.ts`): työpöytäsovelluksen tapaan ryhmitellyt valikot. Tiedosto: Uusi, Avaa kirjastosta (⌘O), Avaa tiedostosta, Tallenna kirjastoon (⌘S), Tallenna tiedostoon, Vie 3MF (⌘E) ja Vie STL. Muokkaa: Kumoa (⌘Z) ja Tee uudelleen (⇧⌘Z). Pikanäppäimeen saa Shiftin etuliitteellä `shift+`; pikanäppäimet eivät toimi, kun jokin ikkuna on auki. Näytä: Mitat, Suljettuna ja Rautalanka valintamerkein sekä kamerakulmat Viisto, Edestä, Sivulta ja Ylhäältä (`PreviewScene.setView`: liukuu kulmaan ja sovittaa koko mallin näkymään). Asetukset: Tulostin, Filamentit, Oletukset, Kirjasto. Ikkunat (asetukset, tietoja, kirjasto) suljetaan oikean yläkulman ruksista (`ui/dialogClose.ts`), Esc-näppäimellä tai napsauttamalla ikkunan ulkopuolelle. Tietoja: ikkuna (`ui/aboutDialog.ts`), jossa on versio (`package.json`), lyhyt kuvaus, käytetyt avoimen lähdekoodin kirjastot lisensseineen (`CREDITS`; lisää uusi kirjasto sinne) ja tekijänoikeusrivi. Valikot avautuvat napsauttamalla, vaihtuvat osoittimella kun yksi on auki, ja toimivat nuolinäppäimillä; Esc sulkee. Uusi komento lisätään `main.ts`:n `createMenuBar`-kutsuun.
- **Paneeli** (`ui/boxPanel.ts`): osiot Mitat, Seinämät, Kansi, Väliseinät ja Tulostus kortteina. Kentät syntyvät `BOX_SPEC`istä (tyyppi, rajat, askel); `SECTIONS` määrää vain ryhmittelyn, yksikön, ohjetekstin ja näkyvyysehdon. Harvoin tarvittava hienosäätö on avattavassa osassa (Sovitus ja napsautus; Kerros ja filamentti).
- **Säätimet** (`ui/controls.ts`): numero = liukusäädin + tarkka kenttä yksikköineen (pilkku tai piste kelpaa, nuolinäppäimet askeltavat, Shift kymmenkertaistaa); vapaa teksti tekstikenttänä (`textControl`); kahden–neljän vaihtoehdon valinnat painikeryhmänä; totuusarvoiset valinnat valintaruutuina (`checkboxControl`); pitkät listat valikkona.
- **Kytkin on varattu kokonaisen osion päälle ja pois kytkemiseen:** `SectionDef.toggle` nimeää totuusarvoparametrin, jonka kytkin tulee osion otsikkoriville (Kansi: `lid`, Väliseinät: `dividers`). Pois päältä osiosta näkyy vain otsikkorivi, ja arvot säilyvät.
- **Viestit oikeassa kohdassa:** varoitus näytetään sen säätimen alla, jota se koskee (`Panel.setMessages`), ja avattava osa aukeaa itsestään, jos sen sisällä on varoitus. Alapalkissa näkyvät vain yleiset huomiot (esim. ei mahdu tulostusalueelle) ja linkki "N huomiota asetuksissa", joka vierittää ensimmäiseen. Vihjeet (kuten paksuussuositus) käyttävät samaa paikkaa eri sävyllä ja voivat sisältää Käytä-napin.
- **Alapalkki:** suljetun kotelon ulkomitat, sisätilavuus (`layout.capacityMm3`, millilitroina tai litroina), filamentti, hinta ja aika sekä vientinapit (ensisijainen Vie 3MF, toissijainen STL) ovat aina näkyvissä. Tarkat tiedot (osien mitat, rakenne, arviot ja vientiohje) ovat paneelin lopussa avattavassa kortissa.
- **Näkymän vaihto:** 3D-näkymän vasemmassa alakulmassa on kytkin Tulostusasettelu | Suljettuna; sama löytyy Näytä-valikosta. Vaihto on animoitu (`PreviewScene.setClosed`): runko ja kansi liukuvat keskelle, kansi nousee kaaressa, kääntyy ympäri ja laskeutuu rungon päälle, ja kamera sovittaa näkymän samalla. Jos kotelossa on irtonainen väliseinäkappale, se liikkuu kolmessa osassa, jotta se ei kulje rungon seinän läpi: suoraan ylös, vaakasuoraan rungon päälle (rungon mukana, joka itsekin liukuu keskelle) ja alas pohjalle; kansi seuraa perässä. Näkymä saa aina tulostusasettelun kaksi kappaletta (`setModel`) ja asettaa ne itse (`applyPose`); mittalaput ovat piilossa liikkeen ajan.
- **Zoom:** näkymän oikeassa alakulmassa, paneelin vieressä, ovat painikkeet −, + ja Sovita (`PreviewScene.zoom`, `fit`). Sovita säilyttää katselusuunnan.
- **Kortit ovat maitolasia ja leijuvat 3D-näkymän päällä** (leveällä näytöllä): sivupalkilla ei ole omaa taustaa, vaan jokainen kortti ja alapalkki on oma lasilevynsä (`backdrop-filter`). Näkymä jatkuu korttien takana ja välissä, joten tulostusalueen reunat eivät katkea paneelin reunaan. `PreviewScene.setRightInset` siirtää kuvaa puolet peitetystä leveydestä (`camera.setViewOffset`), jolloin malli pysyy keskellä näkyvää osaa, ja kamerakulmien sovitus laskee vain näkyvän leveyden. Kapealla näytöllä paneeli on näkymän alla eikä peitä mitään.
- **Asetusikkuna** on maitolasia: puoliläpinäkyvä tausta ja `backdrop-filter`-sumennus, jonka läpi 3D-näkymä kuultaa.
- **Sisääntulo:** sivu avautuu portaittain: ensin 3D-näkymä häivyttyy esiin, sitten yläpalkki, sitten kortit yksi kerrallaan ja viimeisenä näkymän pienet painikkeet (noin 1,3 s). `index.html`:n `html`-elementillä on luokka `booting`, joka piilottaa kaiken; `main.ts` vaihtaa sen luokaksi `entering`, kun ensimmäinen kotelo on piirretty, ja poistaa senkin kahden sekunnin päästä, jotta myöhemmin luodut kortit näkyvät heti. Jokainen lasikortti animoidaan itse, koska vanhemman häivytys sammuttaisi lasten taustasumennuksen. `prefers-reduced-motion` poistaa animaation.
- **Ensikäynnin vinkit** (`ui/welcome.ts`, `createWelcome`): lasikortti 3D-näkymän vasemmassa yläkulmassa kertoo kolme asiaa (mittojen raahaus, valmiit mallit, 3MF-vienti). Se näkyy kerran sisääntulon jälkeen (avain `vase-generator:welcome-seen`), ei estä käyttöä, ja valikon Tietoja → Näytä vinkit tuo sen takaisin. Tekstit ovat `WELCOME`ssa.
- **Pienen näytön ilmoitus** (`addSmallScreenNotice`): puhelimella (leveys alle 700 px tai korkeus alle 420 px) koko sivun peittää ilmoitus, että työkalu tarvitsee tabletin tai tietokoneen. Näkyvyys on pelkkä mediakysely, ja Jatka silti -nappi poistaa ilmoituksen siltä käynniltä. Pystyssä oleva tabletti (768 px) ei näe sitä.
- **Sivun kuvaus ja jakokuva:** `index.html`:ssä on kuvaus, Open Graph -tiedot ja kuvake (`public/favicon.svg`). Jakokuva `public/og.png` (1200 × 630) tehdään sivusta `scripts/og.html`, joka piirtää logon, iskulauseen ja kotelon sovelluksen omalla piirturilla. Kuvan saa uudelleen, kun kehityspalvelin on käynnissä: `"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --hide-scrollbars --enable-unsafe-swiftshader --window-size=1200,630 --virtual-time-budget=8000 --screenshot=public/og.png http://localhost:5173/scripts/og.html`. Osoitteet ovat `index.html`:ssä kiinteästi `https://bamboox.wilska.fi`.
- **Tyylit** (`style.css`): värit, säteet ja mitat ovat CSS-muuttujina tiedoston alussa. Tumma teema; kohdistus näkyy aina (`:focus-visible`), ja `prefers-reduced-motion` poistaa siirtymät.
- **Kielet:** suomi ja englanti. Tekstit ovat tiedostoissa `ui/lang/fi.ts` ja `ui/lang/en.ts`, joissa on täsmälleen samat nimet ja muodot (suomi on mallina; TypeScript ja testi `tests/ui.test.ts` valvovat). `ui/strings.ts` valitsee kielen ja vie tekstit samoilla nimillä kuin ennen (`BOX`, `MENU`, …) sekä `LOCALE`n ja `DECIMAL_SEPARATOR`in numeroiden muotoiluun. Kieli valitaan valikosta Asetukset (avain `vase-generator:language`); ilman valintaa suomenkielinen selain saa suomen ja muut englannin. Vaihto lataa sivun uudelleen, avoin kotelo säilyy. Uusi teksti lisätään molempiin tiedostoihin; uusi kieli on uusi tiedosto, rivi `LANGUAGES`-listaan ja haara `strings.ts`:ään.
- Kaikki näkyvä teksti tulee `ui/strings.ts`:n kautta; älä kirjoita tekstiä tai desimaalipilkkua muualle koodiin. Painikeryhmien lyhyet nimet ovat `SEGMENT_LABELS`issa ja täydet nimet vihjetekstinä.

## Asetukset

- Ylävalikon **Asetukset** avaa ikkunan (`ui/settingsDialog.ts`). **Filamentit**-välilehdellä (`ui/filamentTab.ts`) on kolme osaa: valmistajat avattavina ryhminä, joissa jokaisella filamentilla on oma ruksi sekä Valitse kaikki / Tyhjennä (avain `vase-generator:enabled-filaments`; oletuksena kuusi yleistä Bambun filamenttia, `DEFAULT_ENABLED`; vanhan version pakettikytkimet siirtyvät kerran), jokaisen tarjolla olevan filamentin oma ostohinta (€/kg) listahinnan rinnalla, ja omat filamentit (avain `vase-generator:custom-filaments`): lomake, jossa on nimi, tyyppi (pohjaprofiili), hinta, tiheys, lämpötilat, pinta ja värit värivalitsimella. Tyypin vaihto tuo sen tavalliset arvot.
- Hinnat tallentuvat selaimen localStorageen (`printer/prices.ts`, avain `vase-generator:filament-prices`), eivät mallitiedostoihin. Tyhjä, virheellinen tai listahintaa vastaava arvo poistaa oman hinnan.
- Oma hinta ohittaa profiilin listahinnan: materiaalin valinta ja hinnan muutos asettavat avoimen mallin `filamentPrice`-arvon (`priceOf`).
- **Tulostin** (`printer/machine.ts`, avain `vase-generator:machine`): malli (`printer`), suutin (0,2 / 0,4 / 0,6 / 0,8 mm) ja tulostusalue (oletus P2S:n 256 × 256 × 256 mm). Nämä ovat tulostimen pysyviä ominaisuuksia, joten ne eivät ole mallin parametreja eivätkä tallennu mallitiedostoihin. Suuttimen vaihto asettaa avoimen mallin kerroskorkeuden suuttimen ja laadun mukaiseksi.
- **Tulostuslevy** (`MachineSettings.plate`, Tulostin-välilehti): Teksturoitu PEI (oletus), Sileä PEI / High Temp, Engineering ja Cool Plate SuperTack, Bambu Studion omilla nimillä (`PLATE_OPTIONS`). Valinta menee 3MF-vientiin avaimeen `curr_bed_type`. Tavallista Cool Platea P2S ei tue, joten sitä ei tarjota.
- **Oletukset** (`box/defaults.ts`, avain `vase-generator:box-defaults`): nappi tallentaa avoimen kotelon arvot uuden kotelon lähtöarvoiksi. Koko (`innerWidth`, `innerDepth`, `innerHeight`) ja `lidHeight` eivät tallennu. Valikon **Tiedosto → Uusi** aloittaa kotelon näistä arvoista (`newBoxParams`), samoin ensimmäinen käynnistys ilman automaattitallennusta.
- Ikkunassa on välilehdet (**Tulostin**, **Filamentit**, **Oletukset**). Uusi asetusryhmä lisätään `settingsDialog.ts`:n `tabs`-listaan omana välilehtenään.

## Valmiit mallit, alusta ja jakolinkki

- **Valmiit mallit** (`src/box/presets.ts`, `PRESETS`): kirjaston oma osio Omien koteloiden alla. Malli avautuu uutena, tallentamattomana kotelona, jolla on mallin nimi. Kaikilla on sama ulkoasu (`PRESET_STYLE`: kulman säde 6 mm, reunan pyöristys 1,5 mm, tasapintainen kansi), ja malli määrää lähinnä sisämitat; käyttäjän oma filamentti ja tulostusasetukset säilyvät (`presetParams`). Paristomalleissa on kiinteät väliseinät. Gridfinity-kokoisissa rasioissa on vain ruudun ulkomitat (42 mm − 0,5 mm), ei pohjalevyyn lukittuvaa jalkaprofiilia. Filamenttirullan runko ja kansi eivät mahdu vierekkäin 256 mm:n alustalle. Nimet ovat kielitiedostojen `PRESET_NAMES`issa. **Kulmapyöristys vie tilaa sisällön kulmista:** teräväkulmainen esine tarvitsee 6 mm:n pyöristyksessä noin 1,8 mm pelivaraa joka sivulle, ei pelkkää millin lisää. Siksi mallilla on `holds` (sisällön leveys, syvyys ja kulman säde; `perCompartment`, jos jokaisessa lokerossa on yksi), ja `fitsRounded` tarkistaa, että sisältö mahtuu pyöristetyn sisätilan kulmiin. Testi `tests/presets.test.ts` ajaa tarkistuksen jokaiselle mallille ja varmistaa lisäksi, että malli on validi ja vesitiivis. Uudelle mallille annetaan aina `holds`, jos se on tehty tietylle esineelle.
- **Haku:** kirjaston otsikkorivin hakukenttä suodattaa molempien osioiden kortit nimen perusteella (kaikki kirjoitetut sanat, järjestyksestä ja kirjainkoosta riippumatta); tyhjä osio piilotetaan.
- **Usean kotelon vienti** (`exportPlate` `main.ts`:ssä, `export/plate.ts`): kirjaston kortissa on ruksi, ja otsikkorivin nappi "Vie samaan 3MF-tiedostoon" vie ruksatut kotelot yhtenä 3MF-projektina. Jokaisen kotelon tulostusasettelu on yksi lohko, ja lohkot ladotaan riveihin alustan leveyden mukaan (`packBlocks`). Jos kaikki eivät mahdu, rivit jatkuvat alustan yli eikä mikään mene päällekkäin; käyttäjälle kerrotaan, että osa pitää siirtää toiselle alustalle. Projektilla on yhdet tulostusasetukset: ne tulevat ensimmäisestä valitusta kotelosta.
- **Jakolinkki** (`export/share.ts`, Tiedosto → Kopioi jakolinkki): kotelon oletuksista poikkeavat parametrit ja nimi pakataan osoitteen `#box=`-osaan (base64url). Osoitteen #-osa ei lähde palvelimelle. Avattaessa linkki kulkee saman validoinnin läpi kuin tiedosto (`decodeShare` → `parseBoxDesign`), kotelo avautuu tallentamattomana ja #-osa poistetaan osoitteesta. Oma filamentti ei kulje linkissä: vastaanottajalla se korjautuu oletusfilamentiksi.

## Nimi, kirjasto ja kumoaminen

- **Nimi:** kotelolla on nimi (`design.name` `main.ts`:ssä, kenttä `#design-name` yläpalkissa). Se tallentuu tiedostoon (`{ app, version, tool, name, params }`) ja antaa nimen vientitiedostoille (`boxFileBase`); nimettömän kotelon tiedostonimi tulee sisämitoista (`box_60x40x30`). Nimi ei ole `BoxParams`in osa.
- **Kirjasto** (`src/library/`): tallennetut kotelot, yksi JSON-tiedosto koteloa kohden, tiedostonimenä kotelon nimi (`libraryId`). Tallennuspaikka on käyttäjän valitsema kansio (File System Access API, vain Chrome ja Edge; kahva muistetaan IndexedDB:ssä ja selain voi kysyä luvan uudelleen kerran istunnossa) tai muuten selaimen IndexedDB (`bamboox-library`). Paikka valitaan asetusten Kirjasto-välilehdellä; vaihdettaessa kotelot kopioidaan uuteen paikkaan (`copyDesigns`; mitään ei korvata eikä vanhasta paikasta poisteta). Kansio on itsessään koko kirjasto, joten sen voi myös siirtää levyllä ja valita uudelleen.
- **Tallenna kirjastoon (⌘S)** vie avoimen kotelon kirjastoon (`queueLibrarySave`). Nimetön kotelo saa nimen mitoistaan, ja jos nimi on jo toisella kotelolla, perään tulee numero (`uniqueName`). Sen jälkeen muutokset tallentuvat itsestään 0,8 s:n viiveellä, ja nimen vaihto nimeää tiedoston uudelleen. Tallennukset ajetaan jonossa, ja tila kaapataan heti, koska kotelo voi vaihtua ennen kuin tallennus ehtii ajoon (`designToken`). Kansion lupaa voi pyytää vain käyttäjän toiminnosta, joten automaattitallennus ilman lupaa näyttää vain ilmoituksen.
- **Avausnäkymä** (`ui/libraryView.ts`, Tiedosto → Avaa kirjastosta): ruudukko kortteja, joissa on kuva suljetusta kotelosta filamentin valitulla värillä, nimi ja suljetun kotelon ulkomitat; uusin ensin, avoin kotelo korostettuna. Kuvat piirretään tiedoston arvoista (`preview/thumbnail.ts`), yksi kuva ruudunpäivitystä kohden, joten kuvatiedostoja ei tallenneta. Kortin ×-nappi poistaa kotelon varmistuksen jälkeen. Kansion muut JSON-tiedostot ohitetaan.
- **Tiedostot:** Tallenna tiedostoon lataa saman JSON-tiedoston, ja Avaa tiedostosta lukee sen (`export/design.ts`). Tiedostosta avattu kotelo ei ole kirjastossa ennen tallennusta. `tool` kertoo työkalun (`ToolId`, nyt aina `'box'`); tiedosto, jonka `tool` puuttuu tai on muu (esim. vanha maljakkotallennus), hylätään ilmoituksella.
- Lataus kulkee `validateBoxParams`-funktion läpi: puuttuvat arvot saavat oletukset, tuntemattomat ohitetaan ja virheelliset korjataan, joten vanhat ja uudemmat tiedostot aukeavat.
- **Kumoa ja tee uudelleen** (`app/history.ts`): historia tallentaa mallin tilat (parametrit ja nimi) JSON-muodossa. `designChanged` kirjaa tilan jokaisen generoinnin jälkeen; alle 0,5 s:n välein tulevat muutokset yhdistyvät yhdeksi askeleeksi, joten liukusäätimen veto on yksi kumottava muutos. Enintään 100 askelta. Uusi tai avattu kotelo aloittaa historian alusta (`replaceDesign`).
- Viimeisin malli tallentuu lisäksi automaattisesti localStorageen (try/catch) ja palautuu, kun sivu avataan uudelleen; mukana on tieto siitä, mikä kirjaston tiedosto se on (`vase-generator:library-id`).
- Tiedostojen `app`-tunniste (`vase-generator`) ja localStorage-avainten etuliite (`vase-generator:`) ovat sovelluksen entisen nimen mukaiset. Niitä ei ole muutettu, jotta aiemmin tallennetut kotelot ja värivalinnat toimivat edelleen.

---

## Uuden työkalun lisääminen

Sovelluksessa on nyt yksi työkalu, eikä välilehtipalkkia ole. Rakenne on kuitenkin valmis useammalle: esikatselu, STL- ja 3MF-vienti, tallennuksen kuori, profiilidata ja arviot eivät tiedä kotelosta mitään. Uusi työkalu tehdään samalla kaavalla kuin kotelo:

1. Oma hakemisto `src/<työkalu>/`: `params.ts` (tyyppi, spec, validointi, ei poikkeuksia) ja puhdas generaattori, joka palauttaa `MeshData`n ja osien rajauslaatikot.
2. Oma paneeli `src/ui/<työkalu>Panel.ts`, joka toteuttaa `Panel`-rajapinnan (`panelCommon.ts`), ja tekstit `strings.ts`:ään omaan nimiavaruuteensa (kuten `BOX`).
3. Tunniste `ToolId`-tyyppiin ja `TOOL_IDS`-listaan (`export/design.ts`) sekä oma `parse…Design`-funktio.
4. `main.ts`: työkalukohtaiset kohdat ovat `regenerate`, `buildExportJob`, `saveDesignFile`, `loadDesign`, kirjaston käsittelijät (`loadLibrary`, `queueLibrarySave`), `handleDimensionDrag` ja paneelin luonti. Kun työkaluja on kaksi, lisää näihin haarat aktiivisen työkalun mukaan ja palauta välilehtipalkki työkalupalkkiin (`#toolbar`); `readDesign` kertoo ladatun tiedoston työkalun.
5. Testit: vähintään vesitiiviystesti (`inspectTopology`) jokaiselle generaattorille ja parametrien validointi.

---

## Käytännöt

- Koodi, muuttujanimet ja kommentit **englanniksi**. Käyttöliittymän tekstit suomeksi ja englanniksi kielitiedostoissa (`src/ui/lang/`).
- Pienet, puhtaat funktiot. Geometriassa ei globaalia tilaa.
- Jokaiselle uudelle geometriaominaisuudelle lisätään vähintään vesitiiviystesti.
- Ennen kuin merkitset tehtävän valmiiksi, aja `npm run test` ja `npm run lint`.
- Tee commitit pieninä ja selkeillä viesteillä, yksi ominaisuus kerrallaan.
- **Julkaisu:** push `main`-haaraan julkaisee sivuston osoitteeseen https://bamboox.wilska.fi (Vercel-projekti `bamboox` on kytketty GitHub-repoon `JoonasFI/bamboox`).
- **Muutosloki:** jokainen käyttäjälle näkyvä muutos kirjataan tiedostoon `CHANGELOG.md` (englanniksi, uusin ensin, otsikot Added / Changed / Fixed) samassa muutoksessa. Julkaisun yhteydessä versio nostetaan (`package.json`; näkyy Tietoja-ikkunassa) ja lokiin tulee uusi otsikko päivämäärineen.
- **README** on kahdella kielellä: `README.md` (englanti) ja `README.fi.md` (suomi). Pidä ne samansisältöisinä. Kuvakaappaukset ovat `docs/screenshot.png` (englanti) ja `docs/screenshot.fi.png` (suomi), 1440 × 900, ilman vinkkikorttia.
- Palaute tulee GitHubin issueihin (`ABOUT.feedbackUrl`, linkki Tietoja-ikkunassa ja READMEssa).
