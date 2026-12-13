# FIBA PHP backend setup

The website backend uses PHP 8, PDO, and MySQL through XAMPP. Start Apache and MySQL in the XAMPP Control Panel, then open the website at `http://localhost/FIBA/`. The Node server is not required.

## Database configuration

The PHP backend reads the project `.env` file. Set `FIBA_DB_HOST`, `FIBA_DB_PORT`, `FIBA_DB_NAME`, `FIBA_DB_USER`, and `FIBA_DB_PASS` there. The repository's `.env.example` contains local XAMPP defaults. Replace the `FIBA_DB_PASS` placeholder with the password configured for your MySQL user; do not share or commit that password.

For a new database, import `database/fiba_schema.sql` in phpMyAdmin. For an existing `fiba_school` database, run `database/backend_migration.sql` once if it does not yet have the `contact_messages` and `submission_limits` tables. Run `database/admissions_migration.sql` once to add date of birth, gender, and the five application statuses. Existing applicants' unknown birth dates and genders remain blank. If the existing `news.published_at` column is not nullable, run `database/content_migration.sql` once to support drafts.

## Create an administrator

From the project directory, run the PHP CLI script. It prompts for a username and creates a random password, showing it only once:

```powershell
php admin\create_admin.php
```

Or provide the username as an argument:

```powershell
php admin\create_admin.php admin
```

The admin area currently opens without a username or password at `http://localhost/FIBA/admin/dashboard.html`; the old login URL redirects there. In this temporary mode, PHP admin endpoints accept requests only from this computer. Anyone using the computer can manage the site, so do not deploy this mode or expose the project to other devices.

To reset an existing administrator's password, run `php admin\reset_admin.php` and enter the username when prompted. The script generates a replacement password and prints it once.

## Features

- Public contact and admissions forms submit to `submit.php`.
- The admin enquiries page lists admissions with date of birth, gender, status editing, applicant details, CSV/XLSX import, and totals by application status. Import files require Student Name, Guardian Name, Email, and Class Applied columns; DOB, Gender, Status, Phone, and Message are optional. Files are limited to 5 MB and 500 applicants. XLSX import requires PHP Zip and SimpleXML extensions.
- Staff, news, and gallery pages load published content from `public-content.php`.
- The existing admin HTML/CSS/JS pages retain their current appearance and use `admin/api.php` for dashboard data, content management, and enquiry status updates. Password sign-in is disabled for local testing; the PHP admin routes reject requests that do not originate from this computer.
- Image uploads accept JPG, PNG, or WebP up to 5 MB and are stored in `images/uploads/`. Include that directory in backups.

If a request fails, check the Apache/PHP error log and verify that the PDO MySQL extension is enabled. In production, use HTTPS and a dedicated MySQL user with access only to the FIBA database.
