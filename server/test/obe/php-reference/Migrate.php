<?php
/**
 * Database upgrades. Run automatically from bootstrap: each step runs once, in order,
 * and the version reached is stored in settings.schema_version.
 * Works on MySQL/MariaDB (the real app) and SQLite (the tests).
 */
declare(strict_types=1);

const SCHEMA_VERSION = 2;

function run_migrations(): void
{
    $have = 1;
    try { $have = (int)(q("SELECT svalue FROM settings WHERE skey = 'schema_version'")->fetchColumn() ?: 1); }
    catch (Throwable $e) { return; }                       // database not installed yet
    if ($have >= SCHEMA_VERSION) return;
    try {
        if ($have < 2) migrate_to_2();
    } catch (PDOException $e) {
        // the app's own database user may change data but not tables (safer); then the upgrade is run once as root
        $denied = str_contains($e->getMessage(), 'denied') || in_array((int)($e->errorInfo[1] ?? 0), [1142, 1044, 1045, 1143], true);
        if (!$denied || PHP_SAPI === 'cli') throw $e;
        http_response_code(503);
        echo '<!DOCTYPE html><meta charset="utf-8"><title>Database upgrade needed</title>'
           . '<div style="font:16px/1.55 Calibri,Arial,sans-serif;max-width:640px;margin:60px auto;padding:24px 28px;border:1px solid #d6dbd4;border-radius:6px;color:#1c2b3f">'
           . '<h1 style="font-family:Cambria,Georgia,serif;font-size:24px;margin:0 0 12px">The database needs a one-time upgrade</h1>'
           . '<p>This version adds streams, divisions and course coordinators. The app\'s database account is only allowed to change data, not tables, so the upgrade has to be run once by an administrator.</p>'
           . '<p><b>On the XAMPP laptop:</b> keep MySQL running and double-click <code>upgrade_xampp.bat</code> in the <code>obe</code> folder. Then reload this page.</p>'
           . '<p><b>On a server:</b> run <code>php database/upgrade.php root</code> from the <code>obe</code> folder (it asks for the MySQL root password).</p>'
           . '<p style="color:#6a7584;font-size:14px">Nothing has been changed or lost. Everything already entered stays as it is and is moved into the new layout during the upgrade.</p></div>';
        exit;
    }
    q('DELETE FROM settings WHERE skey = ?', ['schema_version']);
    q('INSERT INTO settings (skey, svalue) VALUES (?, ?)', ['schema_version', (string)SCHEMA_VERSION]);
}

function column_exists(string $table, string $col): bool
{
    if (is_mysql()) return (bool)q("SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?", [$table, $col])->fetchColumn();
    foreach (db()->query("PRAGMA table_info($table)")->fetchAll() as $c) if ($c['name'] === $col) return true;
    return false;
}
function table_exists(string $t): bool
{
    if (is_mysql()) return (bool)q("SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?", [$t])->fetchColumn();
    return (bool)q("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?", [$t])->fetchColumn();
}

/** Version 2: streams, divisions with a coordinator, division-level work, Direct/Indirect templates. */
function migrate_to_2(): void
{
    $my = is_mysql();
    $id = $my ? 'INT UNSIGNED AUTO_INCREMENT PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT';
    $int = $my ? 'INT UNSIGNED' : 'INTEGER';
    $eng = $my ? ' ENGINE=InnoDB' : '';
    $ts = $my ? 'DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP' : "TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP";

    if (!table_exists('streams')) db()->exec("CREATE TABLE streams (id $id, code VARCHAR(20) NOT NULL UNIQUE, name VARCHAR(120) NOT NULL, description TEXT NULL, is_active TINYINT NOT NULL DEFAULT 1)$eng");
    if (!column_exists('courses', 'stream_id')) db()->exec("ALTER TABLE courses ADD COLUMN stream_id $int NULL" . ($my ? '' : ' REFERENCES streams(id)'));

    if (!table_exists('offering_divisions')) db()->exec("CREATE TABLE offering_divisions (id $id, offering_id $int NOT NULL, division VARCHAR(10) NOT NULL, faculty_id $int NULL,
        UNIQUE (offering_id, division), FOREIGN KEY (offering_id) REFERENCES course_offerings(id) ON DELETE CASCADE, FOREIGN KEY (faculty_id) REFERENCES users(id) ON DELETE SET NULL)$eng");
    if (!column_exists('offering_students', 'division')) db()->exec("ALTER TABLE offering_students ADD COLUMN division VARCHAR(10) NOT NULL DEFAULT 'A'");
    if (!column_exists('survey_responses', 'division')) db()->exec("ALTER TABLE survey_responses ADD COLUMN division VARCHAR(10) NULL");
    if (!column_exists('survey_responses', 'tool_key')) db()->exec("ALTER TABLE survey_responses ADD COLUMN tool_key VARCHAR(40) NOT NULL DEFAULT 'survey'");
    if (!column_exists('course_documents', 'division')) db()->exec("ALTER TABLE course_documents ADD COLUMN division VARCHAR(10) NULL");
    if (!column_exists('attainment_runs', 'division')) db()->exec("ALTER TABLE attainment_runs ADD COLUMN division VARCHAR(10) NULL");
    if (!table_exists('assessment_uploads')) db()->exec("CREATE TABLE assessment_uploads (assessment_id $int NOT NULL, division VARCHAR(10) NOT NULL, uploaded_by $int NULL, uploaded_at $ts, students $int NOT NULL DEFAULT 0,
        PRIMARY KEY (assessment_id, division), FOREIGN KEY (assessment_id) REFERENCES assessments(id) ON DELETE CASCADE)$eng");
    if (!table_exists('division_activity')) db()->exec("CREATE TABLE division_activity (offering_id $int NOT NULL, division VARCHAR(10) NOT NULL, akey VARCHAR(40) NOT NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'not_started', remarks TEXT NULL, updated_by $int NULL, updated_at $ts,
        PRIMARY KEY (offering_id, division, akey), FOREIGN KEY (offering_id) REFERENCES course_offerings(id) ON DELETE CASCADE)$eng");
    if (!q("SELECT 1 FROM activities WHERE akey = 'division_attainment'")->fetchColumn()) {
        q("UPDATE activities SET sort_order = sort_order + 1 WHERE sort_order >= 14");
        q("INSERT INTO activities (akey, label, sort_order) VALUES ('division_attainment', 'Division attainment', 14)");
    }

    // every existing offering becomes a course file with one division
    foreach (q('SELECT id, division FROM course_offerings')->fetchAll() as $o) {
        if (q('SELECT 1 FROM offering_divisions WHERE offering_id = ?', [$o['id']])->fetchColumn()) continue;
        $div = ($o['division'] === 'ALL' || $o['division'] === '') ? 'A' : $o['division'];
        $fac = q("SELECT user_id FROM offering_faculty WHERE offering_id = ? ORDER BY CASE role WHEN 'coordinator' THEN 0 ELSE 1 END LIMIT 1", [$o['id']])->fetchColumn();
        q('INSERT INTO offering_divisions (offering_id, division, faculty_id) VALUES (?,?,?)', [$o['id'], $div, $fac ?: null]);
        q('UPDATE offering_students SET division = ? WHERE offering_id = ?', [$div, $o['id']]);
        q('UPDATE survey_responses SET division = ? WHERE offering_id = ?', [$div, $o['id']]);
        q("UPDATE course_documents SET division = ? WHERE offering_id = ? AND doc_type IN ('proposed_plan','actual_plan')", [$div, $o['id']]);
        foreach (q("SELECT id FROM assessments WHERE offering_id = ? AND status IN ('marks_loaded','verified')", [$o['id']])->fetchAll(PDO::FETCH_COLUMN) as $aid) {
            $n = (int)q('SELECT COUNT(DISTINCT m.student_id) FROM marks m JOIN assessment_items i ON i.id = m.item_id WHERE i.assessment_id = ?', [$aid])->fetchColumn();
            q('INSERT INTO assessment_uploads (assessment_id, division, uploaded_by, uploaded_at, students) VALUES (?,?,?,?,?)', [$aid, $div, $fac ?: null, date('Y-m-d H:i:s'), $n]);
        }
        foreach (['proposed_plan', 'actual_plan', 'marks', 'university', 'exit_survey'] as $k) {
            $s = q('SELECT status, remarks, updated_by FROM offering_activity WHERE offering_id = ? AND akey = ?', [$o['id'], $k])->fetch();
            q('INSERT INTO division_activity (offering_id, division, akey, status, remarks, updated_by, updated_at) VALUES (?,?,?,?,?,?,?)',
              [$o['id'], $div, $k, $s['status'] ?? 'not_started', $s['remarks'] ?? null, $s['updated_by'] ?? null, date('Y-m-d H:i:s')]);
        }
        $att = q("SELECT status FROM offering_activity WHERE offering_id = ? AND akey = 'attainment'", [$o['id']])->fetchColumn() ?: 'not_started';
        q('INSERT INTO division_activity (offering_id, division, akey, status, updated_at) VALUES (?,?,?,?,?)', [$o['id'], $div, 'division_attainment', $att, date('Y-m-d H:i:s')]);
        insert_ignore('offering_activity', ['offering_id' => $o['id'], 'akey' => 'division_attainment', 'status' => $att, 'updated_at' => date('Y-m-d H:i:s')]);
    }
    // templates: root = Direct group + Indirect group; Theory needs 2 assignments
    foreach (q('SELECT id, code, template FROM course_categories')->fetchAll() as $c) {
        q('UPDATE course_categories SET template = ? WHERE id = ?', [json_encode(normalize_template(json_decode($c['template'], true), $c['code'])), $c['id']]);
    }
    foreach (q('SELECT o.id, o.template_snapshot, cc.code FROM course_offerings o JOIN course_categories cc ON cc.id = o.category_id WHERE o.template_snapshot IS NOT NULL')->fetchAll() as $o) {
        q('UPDATE course_offerings SET template_snapshot = ? WHERE id = ?', [json_encode(normalize_template(json_decode($o['template_snapshot'], true), $o['code'])), $o['id']]);
    }
}

/**
 * Bring a template to the shape  root -> [Direct group, Indirect group].
 * A survey leaf directly under the root moves into an Indirect group with its weight.
 */
function normalize_template(array $t, string $catCode = ''): array
{
    $kids = $t['children'] ?? [];
    $direct = null; $indirect = null;
    foreach ($kids as $k) {
        if (($k['role'] ?? '') === 'direct') $direct = $k;
        elseif (($k['role'] ?? '') === 'indirect') $indirect = $k;
    }
    if (!$direct) {
        $ind = []; $dir = [];
        foreach ($kids as $k) (empty($k['children']) && ($k['input'] ?? '') === 'survey') ? $ind[] = $k : $dir[] = $k;
        $direct = count($dir) === 1 && !empty($dir[0]['children']) ? $dir[0] : ['label' => 'Direct', 'weight' => 0.8, 'children' => $dir];
        $direct['label'] = 'Direct'; $direct['role'] = 'direct';
        $iw = array_sum(array_map(fn($k) => (float)$k['weight'], $ind)) ?: 0.2;
        $indirect = ['label' => 'Indirect', 'role' => 'indirect', 'weight' => round($iw, 4), 'children' => array_map(fn($k) => array_merge($k, ['weight' => round((float)$k['weight'] / $iw, 4)]), $ind ?: [['key' => 'survey', 'label' => 'Course exit survey', 'weight' => 0.2, 'input' => 'survey']])];
    }
    // mandatory minimums
    $mark = function (array $n) use (&$mark, $catCode): array {
        if (!empty($n['children'])) { $n['children'] = array_map($mark, $n['children']); return $n; }
        if (($n['input'] ?? 'items') === 'items' && !isset($n['min'])) $n['min'] = ($catCode === 'THEORY' && ($n['key'] ?? '') === 'assignment') ? 2 : 1;
        return $n;
    };
    return ['label' => $t['label'] ?? 'CO attainment', 'children' => [$mark($direct), $mark($indirect)]];
}
