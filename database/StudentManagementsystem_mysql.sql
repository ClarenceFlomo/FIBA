-- Converted MySQL-compatible schema for StudentManagementSystem
CREATE DATABASE IF NOT EXISTS `StudentManagementSystem` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `StudentManagementSystem`;

CREATE TABLE IF NOT EXISTS Students (
  StudentID INT AUTO_INCREMENT PRIMARY KEY,
  FirstName VARCHAR(50) NOT NULL,
  LastName VARCHAR(50) NOT NULL,
  Email VARCHAR(100) UNIQUE,
  PhoneNumber VARCHAR(15),
  DateOfBirth DATE,
  Gender VARCHAR(10) CHECK (Gender IN('MALE','FEMALE','OTHER')),
  Address VARCHAR(200),
  EnrollmentDate DATETIME DEFAULT CURRENT_TIMESTAMP,
  Status VARCHAR(20) DEFAULT 'Active' CHECK (Status IN ('Active','Inactive','Graduate','Suspended'))
);

CREATE TABLE IF NOT EXISTS Course (
  CourseID INT AUTO_INCREMENT PRIMARY KEY,
  CourseCode VARCHAR(20) UNIQUE NOT NULL,
  CourseName VARCHAR(100) NOT NULL,
  Credit INT DEFAULT 3 CHECK (Credit BETWEEN 1 AND 6),
  Department VARCHAR(50),
  PrequisiteCourseID INT NULL,
  Description VARCHAR(500),
  FOREIGN KEY (PrequisiteCourseID) REFERENCES Course(CourseID)
);

CREATE TABLE IF NOT EXISTS Enrollment (
  EnrollmentID INT AUTO_INCREMENT PRIMARY KEY,
  StudentID INT,
  CourseID INT,
  Enrollment DATETIME DEFAULT CURRENT_TIMESTAMP,
  Grade VARCHAR(2),
  Semester VARCHAR(20),
  AcademicYear INT,
  Status VARCHAR(20) DEFAULT 'Enrolled' CHECK (Status IN ('Enrolled','Completed','Dropped','Withdraw')),
  FOREIGN KEY (StudentID) REFERENCES Students(StudentID),
  FOREIGN KEY (CourseID) REFERENCES Course(CourseID)
);

CREATE TABLE IF NOT EXISTS Instructors (
  InstructorsID INT AUTO_INCREMENT PRIMARY KEY,
  FirstName VARCHAR(50) NOT NULL,
  LastName VARCHAR(50) NOT NULL,
  Email VARCHAR(100) UNIQUE,
  PhoneNumber VARCHAR(15),
  Department VARCHAR(50),
  HireDate DATE DEFAULT CURRENT_DATE,
  OfficeLocation VARCHAR(50),
  Status VARCHAR(20) DEFAULT 'Active' CHECK (Status IN ('Active','Inactive','OnLeave'))
);

CREATE TABLE IF NOT EXISTS CourseAssignments (
  AssignmentID INT AUTO_INCREMENT PRIMARY KEY,
  CourseID INT,
  InstructorID INT,
  Semester VARCHAR(20),
  AcademicYear INT,
  FOREIGN KEY (CourseID) REFERENCES Course(CourseID),
  FOREIGN KEY (InstructorID) REFERENCES Instructors(InstructorsID)
);

CREATE TABLE IF NOT EXISTS Departments (
  DepartmentID INT AUTO_INCREMENT PRIMARY KEY,
  DepartmentCode VARCHAR(10) UNIQUE NOT NULL,
  DepartmentName VARCHAR(100) NOT NULL,
  ChairPersonID INT,
  OfficeLocation VARCHAR(50),
  PhoneNumber VARCHAR(15),
  FOREIGN KEY (ChairPersonID) REFERENCES Instructors(InstructorsID)
);

-- NOTE: Data inserts were omitted; keep original CSV/SQL inserts for later import.
