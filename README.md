# Home Finance

[Otwórz aplikację](https://evrine777.github.io/home-finance/)

Aplikacja do prowadzenia budżetu domowego. Obsługuje import CSV w PLN, kategorie sklepów, zwroty, limity i raty kredytu. Klasyfikacja działa lokalnie na podstawie słownika i reguł użytkownika.

## Pierwsze uruchomienie

Na iPhonie otwórz stronę w Safari, wybierz Udostępnij → Do ekranu początkowego i uruchom aplikację z ikony. Zacznij od danych demonstracyjnych. Przed importem własnych operacji usuń dane demonstracyjne w Ustawieniach.

## Import z mBanku

1. Wybierz „Importuj plik CSV”, wskaż rachunek i otwórz oryginalny plik CSV w PLN bez zapisywania go w Excelu.
2. Przy układzie z datą księgowania, datą operacji, opisem, tytułem i kwotą aplikacja przechodzi prosto do podglądu. Porównaj liczbę operacji, wpływy, obciążenia i zmianę salda z wyciągiem. Sprawdź pominięte wiersze. Przycisk „Kolumny” pozwala poprawić przypisania.
3. Zatwierdź wybrane wiersze przyciskiem „Importuj”. Przy kolejnych importach wybieraj ten sam rachunek, aby aplikacja mogła wykryć duplikaty.

Budżet domyślnie używa daty operacji. Jeśli pole jest puste, korzysta z daty księgowania. Nazwy sklepów są odczytywane również z tytułu. Kolumna „Numer konta” kontrahenta jest pomijana. Jeśli wyciąg nie zawiera salda, saldo początkowe można uzupełnić w ustawieniach.

Nierozpoznane wpływy BLIK na telefon widać w przepływach bankowych. Aby uwzględnić je w budżecie, w transakcjach wybierz „Wyjaśnij” i określ rodzaj wpływu lub połącz zwrot z zakupem.

## Kategorie sklepów

W zakładce „Transakcje” opcja „Ta sama kategoria dla całego sklepu” jest domyślnie włączona. Zmień kategorię jednego zakupu lub zaakceptuj podpowiedź przyciskiem „✓ OK”. Aplikacja zaktualizuje pozostałe zakupy z tego sklepu we wszystkich miesiącach i zapamięta wybór dla kolejnych importów. Przycisk „Cofnij” przywraca poprzednie przypisania i regułę.

Aby zrobić wyjątek, otwórz zakup i odznacz „Zastosuj do całego sklepu”. Reguły omijają ręcznie poprawione wyjątki, zakupy podzielone na kategorie, zwroty, raty oraz przelewy na telefon. Allegro i Allegro Pay mają osobne reguły. Możesz je zmienić lub usunąć w Ustawieniach w sekcji „Reguły automatyzacji”.

## Prywatność i ograniczenia

- Repozytorium i strona są publiczne. Nie dodawaj do repozytorium historii bankowej ani kopii zapasowych.
- Dane są przechowywane lokalnie w IndexedDB bez szyfrowania bazy i automatycznej synchronizacji. Regularnie eksportuj kopię z hasłem w Ustawieniach. Usunięcie danych witryny może usunąć zapisy.
- W tej samej przeglądarce inne strony z tego samego źródła (protokół, host i port) mogą mieć dostęp do tej bazy. Przed użyciem prawdziwych danych warto wydzielić osobną domenę.
- Wersja testowa. Importer sprawdzono na fikcyjnych danych w układzie mBanku. Nie zweryfikowano go na oryginalnym wyciągu. Weryfikuj duplikaty, daty, salda, przelewy BLIK i wykryte raty. Harmonogram kredytu jest orientacyjny.

## Uruchomienie lokalne

W katalogu aplikacji uruchom `python3 -m http.server 8000 --bind 127.0.0.1` i otwórz http://127.0.0.1:8000/.
