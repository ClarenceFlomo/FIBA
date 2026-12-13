-- Run once against an existing fiba_school database.
USE fiba_school;

ALTER TABLE admissions
    ADD COLUMN date_of_birth DATE NULL AFTER student_name,
    ADD COLUMN gender ENUM('female','male','other','prefer_not_to_say') NULL AFTER date_of_birth,
    MODIFY COLUMN status ENUM('new','reviewing','accepted','declined','applied','admitted','rejected','withdrawn') NOT NULL DEFAULT 'applied';

UPDATE admissions
SET status = CASE status
    WHEN 'new' THEN 'applied'
    WHEN 'reviewing' THEN 'applied'
    WHEN 'declined' THEN 'rejected'
    ELSE status
END;

ALTER TABLE admissions
    MODIFY COLUMN status ENUM('applied','admitted','rejected','accepted','withdrawn') NOT NULL DEFAULT 'applied';