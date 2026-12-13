-- MySQL migration: run once against an existing fiba_school database.
USE fiba_school;

ALTER TABLE news
    MODIFY published_at DATETIME NULL DEFAULT NULL;
