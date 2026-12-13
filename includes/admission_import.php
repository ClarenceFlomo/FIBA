<?php

function admission_import_xml(string $contents): SimpleXMLElement {
    $previous = libxml_use_internal_errors(true);
    try {
        $xml = simplexml_load_string($contents, SimpleXMLElement::class, LIBXML_NONET | LIBXML_COMPACT);
        if ($xml === false) {
            throw new InvalidArgumentException('The Excel file contains invalid XML.');
        }
        return $xml;
    } finally {
        libxml_clear_errors();
        libxml_use_internal_errors($previous);
    }
}

function admission_import_xlsx(string $path): array {
    if (!class_exists(ZipArchive::class)) {
        throw new RuntimeException('Enable the PHP Zip extension to import Excel files.');
    }
    if (!function_exists('simplexml_load_string')) {
        throw new RuntimeException('Enable the PHP SimpleXML extension to import Excel files.');
    }
    $zip = new ZipArchive();
    if ($zip->open($path) !== true) {
        throw new InvalidArgumentException('The Excel file could not be opened.');
    }
    try {
        if ($zip->numFiles > 1000) {
            throw new InvalidArgumentException('The Excel file contains too many entries.');
        }
        $size = 0;
        for ($i = 0; $i < $zip->numFiles; $i++) {
            $entry = $zip->statIndex($i);
            $size += (int) ($entry['size'] ?? 0);
            if ($size > 20 * 1024 * 1024) {
                throw new InvalidArgumentException('The uncompressed Excel file is too large.');
            }
        }

        $workbookContents = $zip->getFromName('xl/workbook.xml');
        $relationsContents = $zip->getFromName('xl/_rels/workbook.xml.rels');
        if ($workbookContents === false || $relationsContents === false) {
            throw new InvalidArgumentException('The selected file is not a valid Excel workbook.');
        }
        $workbook = admission_import_xml($workbookContents);
        $relations = admission_import_xml($relationsContents);
        $sheets = $workbook->xpath('//*[local-name()="sheet"]') ?: [];
        if (!$sheets) {
            throw new InvalidArgumentException('The Excel workbook has no worksheets.');
        }
        $sheetAttributes = $sheets[0]->attributes('http://schemas.openxmlformats.org/officeDocument/2006/relationships');
        $relationshipId = (string) ($sheetAttributes['id'] ?? '');
        $target = '';
        foreach ($relations->xpath('//*[local-name()="Relationship"]') ?: [] as $relation) {
            $attributes = $relation->attributes();
            if ((string) ($attributes['Id'] ?? '') === $relationshipId) {
                $target = (string) ($attributes['Target'] ?? '');
                break;
            }
        }
        if ($target === '') {
            throw new InvalidArgumentException('The first worksheet could not be found.');
        }
        $target = ltrim($target, '/');
        if (substr($target, 0, 3) !== 'xl/') {
            $target = 'xl/' . $target;
        }
        $parts = [];
        foreach (explode('/', $target) as $part) {
            if ($part === '' || $part === '.') {
                continue;
            }
            if ($part === '..') {
                if (!$parts) {
                    throw new InvalidArgumentException('The Excel file contains an invalid worksheet path.');
                }
                array_pop($parts);
            } else {
                $parts[] = $part;
            }
        }
        if (!$parts || $parts[0] !== 'xl') {
            throw new InvalidArgumentException('The Excel file contains an invalid worksheet path.');
        }
        $sheetContents = $zip->getFromName(implode('/', $parts));
        if ($sheetContents === false) {
            throw new InvalidArgumentException('The first worksheet could not be read.');
        }
        $sheet = admission_import_xml($sheetContents);

        $sharedStrings = [];
        $sharedContents = $zip->getFromName('xl/sharedStrings.xml');
        if ($sharedContents !== false) {
            $sharedXml = admission_import_xml($sharedContents);
            foreach ($sharedXml->xpath('//*[local-name()="si"]') ?: [] as $item) {
                $value = '';
                foreach ($item->xpath('.//*[local-name()="t"]') ?: [] as $text) {
                    $value .= (string) $text;
                }
                $sharedStrings[] = $value;
            }
        }

        $rows = [];
        foreach ($sheet->xpath('//*[local-name()="sheetData"]/*[local-name()="row"]') ?: [] as $row) {
            $values = [];
            foreach ($row->xpath('./*[local-name()="c"]') ?: [] as $cell) {
                $attributes = $cell->attributes();
                $reference = (string) ($attributes['r'] ?? '');
                if (!preg_match('/^([A-Z]+)/i', $reference, $matches)) {
                    throw new InvalidArgumentException('The Excel file contains an invalid cell reference.');
                }
                $column = 0;
                foreach (str_split(strtoupper($matches[1])) as $letter) {
                    $column = $column * 26 + ord($letter) - 64;
                }
                $type = (string) ($attributes['t'] ?? '');
                $valueNodes = $cell->xpath('./*[local-name()="v"]') ?: [];
                $value = isset($valueNodes[0]) ? (string) $valueNodes[0] : '';
                if ($type === 's' && $value !== '') {
                    $value = $sharedStrings[(int) $value] ?? '';
                } elseif ($type === 'inlineStr') {
                    $value = '';
                    foreach ($cell->xpath('.//*[local-name()="is"]//*[local-name()="t"]') ?: [] as $text) {
                        $value .= (string) $text;
                    }
                }
                $values[$column - 1] = $value;
            }
            if ($values) {
                ksort($values);
                $rows[] = $values;
                if (count($rows) > 501) {
                    throw new InvalidArgumentException('Import files may contain at most 500 applicants.');
                }
            }
        }
        return $rows;
    } finally {
        $zip->close();
    }
}

function admission_import_date(string $value, bool $isExcel): ?string {
    $value = trim($value);
    if ($value === '') {
        return null;
    }
    if ($isExcel && is_numeric($value) && (float) $value > 0) {
        $date = (new DateTimeImmutable('1899-12-30'))->modify('+' . (int) floor((float) $value) . ' days');
    } else {
        $date = DateTimeImmutable::createFromFormat('!Y-m-d', $value);
        $errors = DateTimeImmutable::getLastErrors();
        if ($date === false || ($errors !== false && ($errors['warning_count'] || $errors['error_count'])) || $date->format('Y-m-d') !== $value) {
            throw new InvalidArgumentException('Date of birth must use YYYY-MM-DD format.');
        }
    }
    if ($date > new DateTimeImmutable('today')) {
        throw new InvalidArgumentException('Date of birth cannot be in the future.');
    }
    return $date->format('Y-m-d');
}

function admission_import_length(string $value): int {
    return function_exists('mb_strlen') ? mb_strlen($value, 'UTF-8') : strlen($value);
}

function admission_import_file(array $file): array {
    if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK || empty($file['tmp_name']) || !is_uploaded_file($file['tmp_name'])) {
        throw new InvalidArgumentException('Choose a valid CSV or Excel (.xlsx) file to import.');
    }
    if ((int) ($file['size'] ?? 0) > 5 * 1024 * 1024) {
        throw new InvalidArgumentException('Import files must be 5 MB or smaller.');
    }

    $extension = strtolower(pathinfo((string) ($file['name'] ?? ''), PATHINFO_EXTENSION));
    if ($extension === 'csv') {
        $stream = fopen($file['tmp_name'], 'rb');
        if ($stream === false) {
            throw new InvalidArgumentException('The CSV file could not be read.');
        }
        $rows = [];
        try {
            while (($row = fgetcsv($stream)) !== false) {
                if (count($rows) >= 501) {
                    throw new InvalidArgumentException('Import files may contain at most 500 applicants.');
                }
                $rows[] = $row;
            }
        } finally {
            fclose($stream);
        }
        $isExcel = false;
    } elseif ($extension === 'xlsx') {
        $rows = admission_import_xlsx($file['tmp_name']);
        $isExcel = true;
    } else {
        throw new InvalidArgumentException('Choose a CSV or Excel (.xlsx) file.');
    }

    if (!$rows) {
        throw new InvalidArgumentException('The import file is empty.');
    }
    $headers = array_map(static function ($header): string {
        $header = preg_replace('/^\xEF\xBB\xBF/', '', (string) $header);
        return trim(preg_replace('/[^a-z0-9]+/i', '_', strtolower($header)), '_');
    }, $rows[0]);
    $aliases = [
        'student_name' => ['student_name', 'student'],
        'guardian_name' => ['guardian_name', 'guardian', 'parent_or_guardian'],
        'email' => ['email', 'email_address'],
        'phone' => ['phone', 'phone_number'],
        'class_applied' => ['class_applied', 'class', 'grade'],
        'date_of_birth' => ['date_of_birth', 'dob'],
        'gender' => ['gender'],
        'status' => ['status', 'application_status'],
        'message' => ['message', 'notes'],
    ];
    $columns = [];
    foreach ($headers as $index => $header) {
        foreach ($aliases as $field => $names) {
            if (in_array($header, $names, true)) {
                $columns[$field] = $index;
                break;
            }
        }
    }
    foreach (['student_name', 'guardian_name', 'email', 'class_applied'] as $required) {
        if (!isset($columns[$required])) {
            throw new InvalidArgumentException('Import file is missing the required "' . str_replace('_', ' ', $required) . '" column.');
        }
    }

    $statuses = ['applied', 'admitted', 'rejected', 'accepted', 'withdrawn'];
    $genders = ['female', 'male', 'other', 'prefer_not_to_say'];
    $applicants = [];
    $errors = [];
    foreach (array_slice($rows, 1) as $rowIndex => $row) {
        $record = [];
        foreach ($columns as $field => $column) {
            $record[$field] = trim((string) ($row[$column] ?? ''));
        }
        if (!array_filter($record, static fn($value): bool => $value !== '')) {
            continue;
        }

        $record['status'] = strtolower(str_replace(' ', '_', $record['status'] ?? ''));
        if ($record['status'] === '') {
            $record['status'] = 'applied';
        } elseif (in_array($record['status'], ['new', 'reviewing'], true)) {
            $record['status'] = 'applied';
        } elseif ($record['status'] === 'withdraw') {
            $record['status'] = 'withdrawn';
        } elseif ($record['status'] === 'declined') {
            $record['status'] = 'rejected';
        }
        $record['gender'] = strtolower(str_replace([' ', '-'], '_', $record['gender'] ?? ''));
        $rowErrors = [];
        foreach (['student_name' => 160, 'guardian_name' => 160, 'email' => 160, 'phone' => 30, 'class_applied' => 80, 'message' => 5000] as $field => $maximum) {
            if (admission_import_length($record[$field] ?? '') > $maximum) {
                $rowErrors[] = str_replace('_', ' ', $field) . ' is too long';
            }
        }
        foreach (['student_name', 'guardian_name', 'class_applied'] as $required) {
            if (($record[$required] ?? '') === '') {
                $rowErrors[] = str_replace('_', ' ', $required) . ' is required';
            }
        }
        if (!filter_var($record['email'] ?? '', FILTER_VALIDATE_EMAIL)) {
            $rowErrors[] = 'email is invalid';
        }
        try {
            $dateOfBirth = admission_import_date($record['date_of_birth'] ?? '', $isExcel);
        } catch (InvalidArgumentException $error) {
            $dateOfBirth = null;
            $rowErrors[] = $error->getMessage();
        }
        if (($record['gender'] ?? '') !== '' && !in_array($record['gender'], $genders, true)) {
            $rowErrors[] = 'gender must be Female, Male, Other, or Prefer not to say';
        }
        if (!in_array($record['status'], $statuses, true)) {
            $rowErrors[] = 'application status is invalid';
        }
        if ($rowErrors) {
            $errors[] = 'Row ' . ($rowIndex + 2) . ': ' . implode(', ', $rowErrors) . '.';
            if (count($errors) >= 20) {
                break;
            }
            continue;
        }
        $applicants[] = [
            'student_name' => $record['student_name'],
            'date_of_birth' => $dateOfBirth,
            'gender' => ($record['gender'] ?? '') !== '' ? $record['gender'] : null,
            'guardian_name' => $record['guardian_name'],
            'email' => $record['email'],
            'phone' => ($record['phone'] ?? '') !== '' ? $record['phone'] : null,
            'class_applied' => $record['class_applied'],
            'message' => ($record['message'] ?? '') !== '' ? $record['message'] : null,
            'status' => $record['status'],
        ];
    }
    if ($errors) {
        throw new InvalidArgumentException(implode(' ', $errors));
    }
    if (!$applicants) {
        throw new InvalidArgumentException('The import file does not contain any applicants.');
    }
    return $applicants;
}