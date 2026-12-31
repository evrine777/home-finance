# Home Finance

[Otwórz aplikację](https://evrine777.github.io/home-finance/)

Aplikacja do prowadzenia budżetu domowego. Obsługuje import CSV w PLN, kategorie sklepów, zwroty, limity i raty kredytu. Klasyfikacja działa lokalnie na podstawie słownika i reguł użytkownika.

## Pierwsze uruchomienie

Na iPhonie otwórz stronę w Safari, wybierz Udostępnij → Do ekranu początkowego i uruchom aplikację z ikony. Zacznij od danych demonstracyjnych. Przed importem własnych operacji usuń dane demonstracyjne w Ustawieniach.

## Prywatność i ograniczenia

- Repozytorium i strona są publiczne. Nie dodawaj do repozytorium historii bankowej ani kopii zapasowych.
- Dane są przechowywane lokalnie w IndexedDB bez szyfrowania bazy i automatycznej synchronizacji. Regularnie eksportuj kopię z hasłem w Ustawieniach. Usunięcie danych witryny może usunąć zapisy.
- W tej samej przeglądarce inne strony z tego samego źródła (protokół, host i port) mogą mieć dostęp do tej bazy. Przed użyciem prawdziwych danych warto wydzielić osobną domenę.
- Wersja testowa. Importer ma ogólne mapowanie CSV i nie został zweryfikowany z rzeczywistym wyciągiem mBanku. Weryfikuj duplikaty, daty, salda, przelewy BLIK i wykryte raty. Harmonogram kredytu jest orientacyjny.

## Uruchomienie lokalne

W katalogu aplikacji uruchom `python3 -m http.server 8000 --bind 127.0.0.1` i otwórz http://127.0.0.1:8000/.
