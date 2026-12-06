# Meegeleverde software

| Onderdeel | Versie | Licentie | Waar |
|---|---|---|---|
| [bwip-js](https://github.com/metafloor/bwip-js) (barcodes tekenen, bevat BWIPP van Terry Burton) | 4.11.4 | MIT | `web/lib/bwip-js-min.js`, licentie in `web/lib/bwip-js-LICENSE.txt` |
| [ZXing-js](https://github.com/zxing-js/library) (barcodes scannen) | 0.23.0 | Apache-2.0 | `web/lib/zxing.min.js`, licentie in `web/lib/zxing-LICENSE.txt` |
| [ZXing core](https://github.com/zxing/zxing) (barcodes op het horloge) | 3.5.3 | Apache-2.0 | Gradle-afhankelijkheid van `wear/` |
| AndroidX (Compose for Wear OS, Wear Tiles, WebKit) | zie `wear/` en `gsm/build.gradle.kts` | Apache-2.0 | Gradle-afhankelijkheden |
| Gradle Wrapper | 8.11.1 | Apache-2.0 | `gradle/wrapper/` |

De bestanden in `web/lib/` zijn ongewijzigd overgenomen uit de npm-pakketten (sha512 gecontroleerd tegen de npm-registry).
