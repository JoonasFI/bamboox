# Bamb∞x

[English](README.md) · **Suomeksi**

Suunnittele napsautuskannellinen kotelo selaimessa ja tulosta se. Aseta koko
liukusäätimillä tai vetämällä mittoja 3D-esikatselussa, lisää väliseinät ja vie valmis
projekti Bambu Studioon tai STL-tiedosto mille tahansa tulostimelle.

**Kokeile: [bamboox.wilska.fi](https://bamboox.wilska.fi)**. Ilmainen, ei tiliä, ei asennusta.

![Bamb∞x: kuusilokeroinen kotelo ja sen kansi 3D-esikatselussa, asetuspaneeli oikealla](docs/screenshot.fi.png)

## Mitä sillä voi tehdä

- **Napsautuskansi.** Kansi napsahtaa runkoon; sovitusta, välystä ja harjannetta voi säätää.
- **Mikä tahansa koko, myös pyöreä.** Anna sisä- tai ulkomitat, tai pyöristä ulkomitat ruudukkoon, jolloin kotelot sopivat vierekkäin ja päällekkäin.
- **Väliseinät.** Irtokappale tai runkoon kiinteät seinät, ja lokerot voivat olla erikokoisia: seiniä siirretään vetämällä esikatselussa.
- **Kannen vaihtoehdot.** Rungon tasalla oleva kansi, sormireikä, lisätila kannen sisällä tai kokonaan kanneton rasia.
- **Teksti kannessa.** Kannen päälle upotettu tekstirivi, joka mitoitetaan kannen koon mukaan.
- **Valmiit mallit.** Pelikortit, paristot, SD-kortit, ruuvauskärjet, vanulaput ja muita lähtökohdaksi.
- **3MF Bambu Studioon.** Projektissa ovat tulostin, filamentti ja tulostusasetukset, joten sen voi viipaloida suoraan. Tuetut tulostimet: P2S, P1S, P1P, X1 Carbon, X1, X1E, A1, A1 mini, A2L ja H2S.
- **STL kaikille muille.**
- **Arviot.** Filamentin määrä, hinta ja tulostusaika näkyvät suunnitellessa.
- **Kirjasto.** Tallenna kotelot selaimeen tai omaan kansioon, vie useita samalle alustalle tai jaa kotelo linkkinä.
- **Suomeksi ja englanniksi.**

Työkalu on tehty ensisijaisesti Bambu Labin tulostimille ja Bambu Studiolle. Se
tarvitsee tabletin tai tietokoneen; puhelimen näyttö on liian pieni.

## Yksityisyys

Kaikki laskenta tehdään selaimessasi. Mallit, kirjasto ja asetukset pysyvät omalla
koneellasi, eikä niitä lähetetä minnekään. Julkaistu sivusto laskee käynnit ja viennit
nimettömästi Vercel Web Analyticsilla: ei evästeitä, eikä mitään kotelon sisällöstä.

## Palaute

Löysitkö vian tai onko sinulla idea? [Avaa issue](https://github.com/JoonasFI/bamboox/issues)
tai kirjoita osoitteeseen contact@wilska.fi. Muutokset on lueteltu [muutoslokissa](CHANGELOG.md)
(englanniksi).

## Kehitys

```bash
npm install
npm run dev      # kehityspalvelin
npm run test     # yksikkötestit
npm run lint     # eslint + tyyppitarkistus
npm run build    # staattinen sivusto dist/-hakemistoon
```

Vite, TypeScript ja three.js; ei palvelinta eikä käyttöliittymäkirjastoa. [docs/DESIGN.md](docs/DESIGN.md)
kuvaa geometrian, parametrit ja käyttöliittymän tarkasti.

### Filamenttipaketit

Muiden merkkien filamentit ovat tiedostoissa `src/filaments/packs/<valmistaja>.json`,
yksi tiedosto valmistajaa kohden. Uuden saa kopioimalla tiedoston `polymaker.json`,
muuttamalla arvot ja avaamalla pull requestin; `npm run test` tarkistaa jokaisen
pakettitiedoston. Jokainen filamentti nimeää Bambu Studion yleisen profiilin, jonka
päälle se rakentuu (`base`), ja muuttaa vain eroavat arvot.

Muiden valmistajien paketit ovat sovelluksessa toistaiseksi piilossa
(`SHOW_OTHER_VENDORS` tiedostossa `src/printer/filaments.ts`); pakettitiedostot ovat
tallella ja testattuina.

## Tue

Jos työkalusta on sinulle hyötyä, voit [tarjota kahvin](https://buymeacoffee.com/joonaswilska).

## Lisenssi

Copyright © 2026 Joonas Wilska

Ohjelma on vapaa ohjelmisto: sitä saa levittää ja muokata Free Software Foundationin
julkaiseman GNU Affero General Public License -lisenssin version 3 ehdoin. Ohjelmalla
ei ole takuuta. Katso [LICENSE](LICENSE).

Tulostin-, filamentti- ja prosessiprofiilit tiedostossa `src/printer/printerData.ts` ja
hakemistossa `src/printer/templates/` on johdettu
[Bambu Studiosta](https://github.com/bambulab/BambuStudio), jonka lisenssi on AGPL-3.0.

Bamb∞x on itsenäinen projekti, jolla ei ole yhteyttä Bambu Labiin eikä sen hyväksyntää.
Bambu Lab ja Bambu Studio ovat Shenzhen Tuozhu Technology Co., Ltd:n tavaramerkkejä.
