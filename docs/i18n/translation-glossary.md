# Translation glossary

- **Glossary version:** 1
- **Date:** 2026-12-17
- **Applies to:** launch target locales `en-GB`, `de`, `es` and `ar`
- **Workflow and review contract:** [README.md](README.md)

This glossary records the approved terminology for security-sensitive Lockr copy, forbidden
variants, and the shared do-not-translate list. It uses the vocabulary from the root
[GLOSSARY.md](../../GLOSSARY.md): **vault**, **item**, **item kind**, **field key**, **secret
field** and **safe view**. A generic entry stored in a vault is an **item**; **account** is only the
login item kind.

Translations must use the approved term in the `de`, `es` and `ar` columns. Changing a term in this
file requires bumping the glossary version, re-reviewing the messages that use it, and recording the
glossary version reviewed in the PR review/notes. Critical corrections update `reviewedAt` as
described in the [translation guide](README.md).

## Approved terms

| Source term (en-GB) | Definition and usage | de | es | ar |
| --- | --- | --- | --- | --- |
| Master password | The password a user enters to unlock a profile or vault, or to confirm deletion. | Master-Passwort | contraseña maestra | كلمة المرور الرئيسية |
| Vault | A top-level encrypted container owned by the user and holding items of every kind. | Tresor | caja fuerte | الخزنة |
| Item | A single entry in a vault: account, card, note or identity. Never use "account" as the generic term. | Eintrag | elemento | عنصر |
| Item kind | The fixed category of an item: account, card, note or identity. | Eintragsart | tipo de elemento | نوع العنصر |
| Account (item kind) | The login item kind: username, email and password. | Konto | cuenta | حساب |
| Card (item kind) | The payment card item kind. | Karte | tarjeta | بطاقة |
| Note (item kind) | The freeform text item kind with a body. | Notiz | nota | ملاحظة |
| Identity (item kind) | The personal identity item kind: name, contact details and address. | Identität | identidad | هوية |
| Secret field | One field key together with its stored secret value. | geheimes Feld | campo secreto | حقل سري |
| Secret (value) | A stored sensitive value such as a password, card number, security code or PIN. | geheimer Wert | valor secreto | قيمة سرية |
| Reveal (show) | Make a masked secret field visible, as in `action.revealField`. | einblenden | mostrar | إظهار |
| Hide (mask) | Mask a revealed secret field again, as in `action.hideField`. | ausblenden | ocultar | إخفاء |
| Copy | Copy a field value to the clipboard, as in `action.copyField`. | kopieren | copiar | نسخ |
| Delete | Permanently destroy an item, vault, account or user data; destructive and critical. | löschen | eliminar | حذف |
| Remove | Detach non-destructive metadata such as a tag; not deletion. | entfernen | quitar | إزالة |
| Lock | Lock a vault or end access to its secrets; `lock_vault` does not end the session. | sperren | bloquear | قفل |
| Unlock | Unlock a vault with the master password. | entsperren | desbloquear | فتح القفل |
| Session | The bounded logged-in period from login or registration until vaults lock. | Sitzung | sesión | الجلسة |
| Wrong master password (`error.auth.*`) | Critical authentication error wording; use the approved phrase for `error.auth.wrong_password`. | Falsches Master-Passwort. | Contraseña maestra incorrecta. | كلمة المرور الرئيسية غير صحيحة. |
| This field is required (`error.validation.*`) | Critical validation error wording; use the approved phrase for `error.validation.required`. | Dieses Feld ist erforderlich. | Este campo es obligatorio. | هذا الحقل مطلوب. |

Useful derived forms:

- German: `Passwörter` (passwords), `Einträge` (items), `Tresore` (vaults), `Anmeldungen`
  (logins in the account kind description), `ausblenden`/`einblenden` for hide/reveal.
- Spanish: `elementos` (items), `cajas fuertes` (vaults), `contraseñas` (passwords),
  `mostrar`/`ocultar` for reveal/hide.
- Arabic: `العناصر` (items), `الخزائن` (vaults), `كلمات المرور` (passwords), plural categories for
  `zero`, `one`, `two`, `few`, `many` and `other` must all be present when a message uses `plural`
  or `selectordinal`.

## Forbidden variants

Do not use these variants in catalogue copy; they blur destructive actions, security state or item
kinds.

| Term | de forbidden | es forbidden | ar forbidden |
| --- | --- | --- | --- |
| Master password | Hauptpasswort, Masterpasswort, Master Password, Chefpasswort | clave maestra, contraseña principal, password maestro | كلمة السر الرئيسية, باسورد رئيسي, كلمة المرور ماستر |
| Vault | Safe, Gewölbe, Schließfach, Vault | bóveda, caja, vault | القبو, الصندوق, الفولت, الخزانة |
| Item | Element, Objekt, Gegenstand, Artikel | artículo, ítem, objeto, entrada | بند, غرض, شيء, مادة |
| Item kind | Elementtyp, Objektart, Kategorie, Art | categoría, clase, tipo de artículo | فئة, صنف, نوع البند |
| Account (item kind) | Account, Benutzerkonto, Login (as the kind name) | cuenta de usuario, login, acceso | حساب المستخدم, تسجيل الدخول (as the kind name) |
| Card (item kind) | Kreditkarte, Bankkarte (as the generic kind name) | tarjeta de crédito, tarjeta bancaria (as the generic kind name) | بطاقة ائتمان, بطاقة بنكية (as the generic kind name) |
| Note (item kind) | Memo, Zettel, Notizen (singular kind name) | apunte, memo, notas (singular kind name) | مذكرة, ملاحظات (singular kind name) |
| Identity (item kind) | Profil, Personendaten | perfil, datos personales | ملف شخصي, بيانات شخصية |
| Secret field | Secret-Feld, Geheimfeld, Passwortfeld (generic), sicheres Feld | campo confidencial, campo privado, campo de secreto | حقل مخفي, حقل خاص, حقل سري للبيانات |
| Secret (value) | Secret, Passwort (when generic), Schlüssel | secreta, contraseña (when generic), valor confidencial | باسورد, كلمة السر (when generic), سر خفي |
| Reveal (show) | enthüllen, aufdecken, offenlegen | revelar, enseñar, exponer, descubrir | كشف, إفشاء, إبراز |
| Hide (mask) | verbergen, verstecken, verdecken | esconder, tapar, cubrir | تغطية, ستر |
| Copy | duplizieren, abschreiben | duplicar, clonar | استنساخ, نقل |
| Delete | entfernen, deletieren, wegwerfen | borrar, suprimir, remover, deletear | إزالة, محو, مسح |
| Remove | löschen, wegnehmen, abziehen | eliminar, borrar, sacar | حذف, إبعاد, إسقاط |
| Lock | schließen, zuschließen, verriegeln | cerrar, trabar | إغلاق, قيد |
| Unlock | öffnen, aufschließen, freigeben | abrir, liberar | فتح (alone), تحرير |
| Session | Session, Zeitspanne | sesión de conexión, período | الفترة, الجلسة المؤقتة |
| Wrong master password | Falsche Hauptpasswort., Ungültiges Passwort., Passwort falsch. | Contraseña maestra equivocada., Password incorrecto., Clave maestra incorrecta. | كلمة السر الرئيسية خاطئة., باسورد خطأ. |
| This field is required | Dieses Feld wird benötigt., Pflichtfeld., Feld erforderlich. | Este campo es requerido., Campo requerido., Este campo se necesita. | هذا الحقل إلزامي., الحقل مطلوب., يجب ملء هذا الحقل. |

Delete vs remove is security-sensitive: `delete` (`löschen` / `eliminar` / `حذف`) destroys data and
belongs to critical copy; `remove` (`entfernen` / `quitar` / `إزالة`) detaches metadata such as a tag.
Keep the distinction in every locale.

## Do-not-translate list

The following are identifiers, proper names or syntax, not translatable prose. Keep them exactly as
written, including casing and script.

| Category | Items | Rule |
| --- | --- | --- |
| Product name | `Lockr` | Never translate, transliterate or inflect. It stays `Lockr` in every locale. |
| Field keys and wire tags | `password`, `card_number`, `security_code`, `pin`, `account`, `card`, `note`, `identity`, `username`, `email`, `display_name`, `full_name`, `phone`, `address_line_1`, `address_line_2`, `city`, `postal_code`, `country`, `brand`, `expiry_month`, `expiry_year`, `title`, `body`, `tags` | These are stored/wire identifiers, never UI copy and never translation keys. The localizable `field.*` labels and placeholders are translated normally using the approved terms above; never replace a field key with a translated identifier. |
| Brand names | `Visa`, `Mastercard`, `American Express`, other card brands and third-party product names | Keep the brand spelling and Latin script; do not translate or transliterate brand names. |
| Technology and platform names | `Lockr`, `Tauri`, `Vue`, `TypeScript`, `WebView2`, `macOS`, `Windows`, `Linux`, `GitHub` | Keep product/platform names as written; surrounding prose is translated. |
| Message identifiers | message IDs such as `action.copyField`, `error.auth.wrong_password`; error codes in `error.<code>`; JSON keys | Never display, translate or use as translation keys; edit descriptors/catalogues, not identifiers. |
| ICU and rich-text syntax | placeholder names such as `{field}`, `{name}`, `{count}`; `{count, plural, ...}` branches; `#`; tags `<strong>`, `<b>`, `<bdi>`, `<em>`, `<code>` | Preserve names, types, tags and plural categories exactly. Never translate or rename a placeholder, and never add HTML tags outside the allowlist. |
| Format identifiers | `MM/YYYY` card expiry format | Card expiry is an identifier, not a localised date; keep `MM/YYYY` unchanged. |
| User-generated data and demo fixtures | vault/item names, notes, tags, identities, `src/seed.ts` demo content | Never translate user content or fixture data; only catalogue messages are translated. |
| Locale tags and key bindings | BCP-47 tags such as `en-GB`, `de`, `es`, `ar`, `en-XA`; key names and shortcuts | Tags are registry identifiers, not translated copy. |

## Review record

When a reviewer approves a locale, record `reviewedBy` and `reviewedAt` on the registry entry as
described in the [translation guide](README.md), and note the glossary version reviewed in the PR. A
term change requires re-review of the messages that use it; critical copy corrections update
`reviewedAt`.
