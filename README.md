# Trener wideo

Wrzucasz film z serii, a aplikacja liczy powtórzenia, mierzy kąty i tempo, ocenia każde powtórzenie w skali 0–100 i mówi, co poprawić najpierw. Na końcu dostajesz raport do wklejenia trenerowi.

Działa w Safari i Chrome na iPhonie i MacBooku. Film jest analizowany na urządzeniu i nigdzie nie jest wysyłany.

## Uruchomienie

**Przez GitHub Pages (iPhone i MacBook).** W repozytorium: Settings → Pages → Source: *GitHub Actions*. Potem Actions → „Testy i publikacja” → Run workflow. Adres pojawi się w Settings → Pages. Na darmowym planie GitHub Pages wymaga publicznego repozytorium. W kodzie nie ma żadnych danych osobowych, a filmy i historia zostają w przeglądarce.

- iPhone: otwórz adres w Safari → Udostępnij → *Do ekranu początkowego*.
- MacBook: Safari → Plik → *Dodaj do Docka*.

**Lokalnie na MacBooku:** `npm start` i `http://localhost:8080`.

Przy pierwszej analizie pobiera się model (9 MB w trybie „Szybko”, 31 MB w „Dokładnie”) i silnik (14 MB). Potem aplikacja działa też bez internetu.

## Jak nagrywać

Telefon nieruchomo na wysokości bioder, całe ciało w kadrze, dokładnie z boku (ćwiczenia „symetria”, podciąganie, ściąganie drążka i wznosy: z przodu lub z tyłu). Jedna seria na film, najlepiej do 60 s. Początek i koniec możesz przyciąć w aplikacji.

## Ćwiczenia

Przysiad, przysiad (symetria), przysiad bułgarski, martwy ciąg, martwy ciąg (symetria), rumuński martwy ciąg, hip thrust, wyciskanie leżąc, wyciskanie nad głowę, pompki, wiosłowanie, podciąganie, ściąganie drążka, uginanie ramion, wznosy bokiem.

## Jak to działa

| Krok | Plik |
|---|---|
| Odczyt klatek z pliku fragmentami (WebCodecs, a gdy go brak: przewijanie wideo) i zapis filmu z nakładką | `js/video.js` |
| 33 punkty ciała na klatkę, MediaPipe Pose Landmarker | `js/pose.js` |
| Wygładzanie, skala cm z proporcji ciała i wzrostu, kąty, powtórzenia, ocena | `js/analyze.js` |
| Definicje ćwiczeń: progi, wagi, wskazówki | `js/exercises.js` |
| Szkielet na filmie | `js/overlay.js` |
| Raport i historia | `js/report.js`, `js/store.js` |

Progi zmienisz w `js/exercises.js`: `good` to 100% punktów, `bad` to 0. Testy: `npm test`.

## Ograniczenia

- **Zaokrąglenia lędźwi nie da się zmierzyć.** Model nie ma punktów na kręgosłupie. Aplikacja prowadzi do dolnej pozycji, żebyś ocenił ją sam.
- Progi to praktyczne wartości trenerskie, a nie normy medyczne.
- Kąty są mierzone w płaszczyźnie kamery. Przy ujęciu skośnym liczone są z modelu 3D, mniej dokładnie, i aplikacja o tym ostrzega.
- Gdy model gubi sylwetkę (np. ławka filmowana od strony głowy), aplikacja odmawia oceny.
- Historia jest osobna na każdym urządzeniu. Przenosi się ją plikiem kopii.

## Prywatność

MediaPipe domyślnie wysyła telemetrię do Google. Blokuje ją polityka `connect-src 'self'` w `index.html`. Nie usuwaj tej linii.

## Licencje bibliotek

MediaPipe Tasks Vision i modele (Apache 2.0), Mediabunny (MPL 2.0), kroje Barlow (OFL 1.1). Teksty licencji są w `vendor/`.
