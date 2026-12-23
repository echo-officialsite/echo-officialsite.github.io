# ECHO — официальный сайт

Статический сайт для GitHub Pages с отдельной авторизацией и базой Supabase.
Дизайн и изображения перенесены из исходного сайта ECHO. Данные прежней базы не
входят в этот репозиторий.

## Публикация
Settings → Pages → Deploy from a branch → main → / (root) → Save.
Адрес: https://ivanezhkov.github.io/echo-website/

## Настройка ECHO ID
1. Создать бесплатный проект Supabase.
2. Выполнить supabase/schema.sql в SQL Editor. Политики RLS закрывают данные
   для гостей; участник видит только собственную заявку, админ читает все.
3. Authentication → URL Configuration: Site URL
   https://ivanezhkov.github.io/echo-website/ ; Redirect URL
   https://ivanezhkov.github.io/echo-website/account.html
4. В Authentication → Providers подключить Discord и Google. В Discord Developer
   Portal и Google Cloud Console создать собственные OAuth приложения.
   К каждому добавить Callback URL, показанный в настройках провайдера Supabase.
   OAuth client secrets хранить ТОЛЬКО в настройках Supabase.
5. В config.js указать URL проекта и публичный publishable/anon ключ.
   Secret/service_role ключи никогда не публиковать.
6. Войти на сайт, затем назначить аккаунт владельца администратором
   через SQL Editor согласно комментарию в schema.sql.
7. Проверить оба входа, выход, создание и отмену заявки, админ-панель,
   а также отсутствие доступа к чужим заявкам.

До завершения настройки новый кабинет показывает уведомление о подключении.
Старый сайт не отключать до успешной проверки всех функций.
