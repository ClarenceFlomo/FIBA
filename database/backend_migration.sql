-- MySQL migration: run this only against an existing fiba_school database.
USE fiba_school;

CREATE TABLE contact_messages (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(160) NOT NULL,
    email VARCHAR(160) NOT NULL,
    phone VARCHAR(30),
    message TEXT NOT NULL,
    status ENUM('new','reviewing','resolved') DEFAULT 'new',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE submission_limits (
    ip_hash CHAR(64) PRIMARY KEY,
    last_submitted_at TIMESTAMP NOT NULL
);
