/* =============================================
   IMPORTS & CORE MODULES
============================================= */
const express = require("express");
const multer = require("multer");
const cors = require("cors");
const fs = require("node:fs");
const csv = require("csv-parser");
const path = require("node:path");
const pdfParse = require("pdf-parse");

// Initialize express app
const app = express();
const PORT = 5000;

// Middleware configuration
app.use(cors());
app.use(express.json());

/* =============================================
   FILE PATHS & DATA INITIALIZATION
============================================= */
const DATA_FOLDER = path.join(__dirname, "data");
const UPLOADS_FOLDER = path.join(__dirname, "uploads");
const BRANCH_FILE = path.join(__dirname, "branches.json");
const BATCH_FILE = path.join(__dirname, "batches.json");
const USERS_FILE = path.join(__dirname, "users.csv");
const STUDENTS_FILE = path.join(__dirname, "students.csv");

if (!fs.existsSync(STUDENTS_FILE)) {
    fs.writeFileSync(STUDENTS_FILE, "Name,Registration_No,email,password\n");
}

// Ensure required directories and files exist
const directories = [DATA_FOLDER, UPLOADS_FOLDER];
directories.forEach(dir => {
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
        console.log(`Created directory: ${dir}`);
    }
});

const jsonFiles = [
    { path: BRANCH_FILE, default: "[]" },
    { path: BATCH_FILE, default: "[]" }
];
jsonFiles.forEach(file => {
    if (!fs.existsSync(file.path)) {
        fs.writeFileSync(file.path, file.default);
        console.log(`Created file: ${file.path}`);
    }
});

if (!fs.existsSync(USERS_FILE)) {
    // The role column will have values 'admin' or 'student'
    fs.writeFileSync(USERS_FILE, "username,password,email,role,Registration_No,Name\n");
    console.log(`Created file: ${USERS_FILE}`);
}

/* =============================================
   HELPER FUNCTIONS
============================================= */

// Reads and parses a CSV file into an array of objects
function readCSV(filePath) {
    return new Promise((resolve, reject) => {
        if (!fs.existsSync(filePath)) return resolve([]);
        const results = [];
        fs.createReadStream(filePath)
            .pipe(csv({
                mapHeaders: ({ header }) => header.trim().replace(/^\uFEFF/, '') // Removes hidden BOM characters
            }))
            .on("data", (data) => results.push(data))
            .on("end", () => resolve(results))
            .on("error", (error) => reject(error));
    });
}

// Writes an array of objects to a CSV file, with special handling for commas in values
function writeCSV(filePath, data) {
    if (!data || data.length === 0) return;
    const headers = Object.keys(data[0]);
    const csvContent = [
        headers.join(","),
        ...data.map(row => headers.map(h => {
            let val = row[h] || "";
            // Special Fix: Quote the Result field (or any field) if it contains a comma
            // This prevents results like "Back-TH2, TH3, TH4AB" from breaking the CSV structure
            if (val.toString().includes(',')) {
                return `"${val}"`;
            }
            return val;
        }).join(","))
    ].join("\n");
    fs.writeFileSync(filePath, csvContent);
}

// Extracts plain text from a PDF file buffer
async function extractPDFText(filePath) {
    const buffer = fs.readFileSync(filePath);
    const data = await pdfParse(buffer);
    return data.text;
}

// Attempts to detect the semester from extracted PDF text using keywords and regex
function detectSemester(text) {
    const t = text.toLowerCase();
    // Use improved regex and keyword matching for sem1 through sem6
    if (t.includes("semester-1") || t.includes("1st sem")) return "sem1";
    if (t.includes("semester-2") || t.includes("2nd sem")) return "sem2";
    if (t.includes("semester-3") || t.includes("3rd sem")) return "sem3";
    if (t.includes("semester-4") || t.includes("4th sem")) return "sem4";
    if (t.includes("semester-5") || t.includes("5th sem")) return "sem5";
    if (t.includes("semester-6") || t.includes("6th sem")) return "sem6";
    
    // Default to a fallback if not found
    return "sem1";
}

// Parses PDF text for student records, extracting registration number, total, and result status
function parsePDFStudents(text) {
    const lines = text.split('\n').map(l => l.trim()).filter(Boolean);

    const students = [];

    // 🔥 Detect subject codes
  const subjectLine = lines.find(l =>
    /TH\d|PR\d|Sessional/i.test(l)
);

if (!subjectLine) {
    console.log("❌ SUBJECT LINE NOT FOUND");
    return [];
}
    if (!subjectLine) return [];

   // 🔥 Extract subjects from MULTIPLE lines (not one line)

// ✅ find header line (contains TH1, TH2 etc)
const headerLine = lines.find(line =>
    line.includes("TH") && line.includes("PR")
);

let subjects = [];

if (headerLine) {
    subjects = headerLine.match(/TH\d+IA|TH\d+|PR\d+/gi) || [];
}

// ✅ ADD THIS LINE (THIS IS THE FIX)
if (!subjects.includes("Sessional")) {
    subjects.push("Sessional");
}

console.log("SUBJECTS:", subjects);

    for (let i = 0; i < lines.length; i++) {

        if (/^F\d{11}/.test(lines[i])) {

            const parts = lines[i].split(/\s+/);
            const Registration_No = parts[0];
            const Name = parts.slice(1).join(" ");

            const nextLine = lines[i + 1] || "";

            // ✅ Extract result
            const resultMatch = nextLine.match(/Pass\(G\)|Pass|Fail|Back-[A-Z0-9,]+/i);
            const Result = resultMatch ? resultMatch[0] : "";

            // 🔥 REMOVE result text
            let clean = nextLine.replace(Result, "");

            // 🔥 Extract only numbers
           // Extract all numbers properly


// ✅ keep only digits
const digits = clean.replace(/\D/g, "");

if (!digits) return;

// ✅ last 3 digits = TOTAL
const Total = digits.slice(-3);

// ✅ remaining = marks
const marksString = digits.slice(0, -3);


// ✅ extract numbers properly
const marks = clean.match(/\d+/g) || [];

// last number = TOTAL (already handled)
marks.pop();

// remaining = subject marks
let student = {
    Registration_No,
    Name,
    Total,
    Result
};

subjects.forEach((sub, index) => {
    student[sub] = marks[index] || "";
});
           
            students.push(student);
        }
    }

    return students;
}
// Merges an old result status with a new one, handling cleared backlogs or new backlogs
function mergeResults(oldResult, newResult) {
    if (!oldResult) return newResult;
    
    // Clean a backlog string to a simple set of subject codes
    const cleanBacklogs = (str) => {
        return str.replace('Back-', '')
                  .replace(/\s/g, '') // Remove spaces
                  .split(',')
                  .filter(s => s); // Remove empty strings
    };

    const oldBacks = oldResult.includes("Back") ? cleanBacklogs(oldResult) : [];
    const newBacks = newResult.includes("Back") ? cleanBacklogs(newResult) : [];

    // Case 1: All backlogs cleared
    if (newResult.toLowerCase().includes("pass")) {
        if (oldBacks.length === 0) return "Pass"; // Should already be "Pass"
        return `${oldResult} (All Cleared)`;
    }

    // Case 2: Backlogs partially cleared or new backlogs added
    const cleared = oldBacks.filter(sub => !newBacks.includes(sub));
    const newlyAdded = newBacks.filter(sub => !oldBacks.includes(sub));

    if (cleared.length === 0 && newlyAdded.length === 0) return oldResult; // No change

    let finalStr = oldResult;
    if (cleared.length > 0) {
        finalStr += ` (Now Cleared: ${cleared.join(", ")})`;
    }
    if (newlyAdded.length > 0) {
        finalStr += ` (New Backs: ${newlyAdded.join(", ")})`;
    }
    return finalStr;
}

// Updates results or existing students in a semester CSV file based on parsed PDF data
async function updateExistingStudents(branch, batch, parsedStudents, semester) {
    const filePath = path.join(DATA_FOLDER, `${branch}_${batch}_${semester}.csv`);
    
    let existing = [];
    if (fs.existsSync(filePath)) {
        existing = await readCSV(filePath);
    }

    let updateCount = 0;
    let newCount = 0;

    // Create a map of existing students for faster lookup
    const studentMap = new Map();
    existing.forEach(row => {
        const regNo = (row["Registration_No"] || row["Registration No"] || "").toString().trim();
        if (regNo) studentMap.set(regNo, row);
    });
parsedStudents.forEach(pdfStudent => {

    console.log("\n----------------------------");
    console.log("PDF STUDENT:", pdfStudent);
    console.log("PDF KEYS:", Object.keys(pdfStudent));

    const reg = pdfStudent.Registration_No.trim();

    console.log("Checking Reg:", reg);
    console.log("Exists in CSV:", studentMap.has(reg));

    if (studentMap.has(reg)) {

        const oldRow = studentMap.get(reg);

        let updatedStudent = {
            ...oldRow,
            ...pdfStudent,

            Result: mergeResults(
                oldRow.Result || "",
                pdfStudent.Result || ""
            )
        };

        // ✅ FIX: THIS MUST BE INSIDE IF
        Object.keys(pdfStudent).forEach(pdfKey => {

            if (
                pdfKey === "Registration_No" ||
                pdfKey === "Name" ||
                pdfKey === "Total" ||
                pdfKey === "Result"
            ) return;

            const normalizedPdfKey = pdfKey.trim().toUpperCase();

            const matchingKey = Object.keys(oldRow).find(k =>
                k.trim().toUpperCase() === normalizedPdfKey
            );

            if (matchingKey && pdfStudent[pdfKey] !== "") {
                updatedStudent[matchingKey] = pdfStudent[pdfKey];
            }
        });

        studentMap.set(reg, updatedStudent);

        console.log("UPDATED ROW:", updatedStudent);

        updateCount++;

    } else {

        studentMap.set(reg, pdfStudent);
        newCount++;
    }

});

    const updatedData = Array.from(studentMap.values());
    const cleanedData = updatedData.map(row => {
    delete row.Name; // ❌ removes duplicate column
    return row;
});
    writeCSV(filePath, cleanedData);
    
    console.log(`Processed ${semester}: ${updateCount} updated, ${newCount} new saved.`);
}

// Normalizes the result status to a standard key for dashboard aggregation
function getResultStatus(resultText) {
    if (!resultText) return "unknown";
    const r = resultText.toLowerCase();
    if (r.includes("fail")) return "fail";
    if (r.includes("back")) return "backlog";
    if (r.includes("pass")) return "pass";
    return "unknown";
}

// Helper to extract the result status from a row, handling column naming variations
function extractResult(row) {
    const keys = ["Result", "RESULT", "status", "Status"];
    for (let key of keys) {
        if (row[key]) return row[key].toString();
    }
    // As a final fallback, try to find a value that matches a result pattern
    return Object.values(row).find(v => /pass|fail|back/i.test(v)) || "";
}

/* =============================================
   AUTHENTICATION SYSTEM: ADMIN
============================================= */

app.post("/signup", async (req, res) => {
    try {
        const { username, password, email } = req.body;
        const users = await readCSV(USERS_FILE);
        const existing = users.find(u => u.username === username);
        
        if (existing) {
            return res.status(400).json({ message: "Username already exists" });
        }
        
        // Append new user with empty student fields
        const newLine = `${username},${password},${email},admin,,\n`;
        fs.appendFileSync(USERS_FILE, newLine);
        res.json({ message: "Admin signup successful" });
    } catch (err) {
        res.status(500).json({ error: "Signup failed" });
    }
});

app.post("/login", async (req, res) => {
    try {
        const { username, password } = req.body;
        const users = await readCSV(USERS_FILE);
        const user = users.find(u => 
            u.username && u.username.trim() === username.trim() && 
            u.password && u.password.trim() === password.trim()
        );
        
        if (user) {
            res.json({ message: "Login successful", user: { ...user, role: user.role || "admin" } });
        } else {
            res.status(401).json({ message: "Invalid credentials" });
        }
    } catch (err) {
        res.status(500).json({ error: "Login failed" });
    }
});

/* =============================================
   AUTHENTICATION SYSTEM: STUDENT
============================================= */

// Student Signup
app.post("/student/signup", async (req, res) => {
    try {
        const { Registration_No, Name, password, email } = req.body;

        const students = await readCSV(STUDENTS_FILE);

        const existing = students.find(s =>
            s.Registration_No?.trim() === Registration_No.trim()
        );

        if (existing) {
            return res.status(400).json({ message: "Registration number already registered" });
        }

        const newLine = `${Name},${Registration_No},${email},${password}\n`;

        fs.appendFileSync(STUDENTS_FILE, newLine);

        res.json({ message: "Student registration successful" });

    } catch (err) {
        console.error(err);
        res.status(500).json({ error: "Student signup failed" });
    }
});

// Student Login
app.post("/student/login", async (req, res) => {
    try {
        const { Registration_No, password } = req.body;

        const students = await readCSV(STUDENTS_FILE);

        const student = students.find(s =>
            s.Registration_No?.trim() === Registration_No.trim() &&
            s.password?.trim() === password.trim()
        );

        if (student) {
            res.json({
                message: "Login successful",
                user: { ...student, role: "student" }
            });
        } else {
            res.status(401).json({ message: "Invalid student credentials" });
        }

    } catch (err) {
        console.error(err);
        res.status(500).json({ error: "Student login failed" });
    }
});

/* =============================================
   STUDENT RESULT MANAGEMENT & DASHBOARD
============================================= */

app.get("/student", async (req, res) => {
    try {
        const { regno, branch, batch } = req.query;
        if (!regno) {
            return res.status(400).json({ message: "Missing required parameter: Registration_No" });
        }

        // Search through all data files of a specific branch and batch to find all semester records
        const filePrefix = `${branch}_${batch}_`;
        const files = fs.readdirSync(DATA_FOLDER).filter(f => f.startsWith(filePrefix) && f.endsWith(".csv"));
        
        let studentData = [];

        for (const file of files) {
            const data = await readCSV(path.join(DATA_FOLDER, file));
            const record = data.find(row => {
                const reg = (row["Registration_No"] || row["Registration No"] || "").toString().trim().toLowerCase();
                return reg === regno.toLowerCase().trim();
            });
            if (record) {
                // Add semester info from filename
                const semester = file.split('_').pop().replace('.csv', '');
                studentData.push({ ...record, semester });
            }
        }

        if (studentData.length === 0) {
            return res.status(404).json({ message: "Student record not found" });
        }

        // Try to locate a corresponding PDF result sheet
        const pdfFileName = `${regno}.pdf`;
        const uploadsDir = path.join(UPLOADS_FOLDER, `${branch}_${batch}`);
        const pdfFilePath = path.join(uploadsDir, pdfFileName);

        res.json({
            student: studentData,
            pdf: fs.existsSync(pdfFilePath) ? `/uploads/${branch}_${batch}/${pdfFileName}` : null
        });
    } catch (err) {
        res.status(500).json({ error: "Failed to fetch student data" });
    }
});

app.get("/dashboard/batch", async (req, res) => {
    try {
        const { branch, batch } = req.query;
        const files = fs.readdirSync(DATA_FOLDER).filter(f => f.startsWith(`${branch}_${batch}_`) && f.endsWith(".csv"));
        
        // Use a Map to consolidate all records for each student across all semesters
        const studentMap = new Map();

        for (const file of files) {
            const data = await readCSV(path.join(DATA_FOLDER, file));
            data.forEach(row => {
                const reg = (row["Registration_No"] || row["Registration No"] || "").trim();
                if (!reg) return;
                if (!studentMap.has(reg)) {
                    studentMap.set(reg, []);
                }
                studentMap.get(reg).push(row);
            });
        }

        let total = studentMap.size;
        let passed = 0;
        let fail = 0;
        let backlog = 0;

        studentMap.forEach((sems) => {
            let status = "pass";
            // A student only passes the batch if they have passed all semesters
            for (const sem of sems) {
                const result = extractResult(sem);
                const resStatus = getResultStatus(result);
                
                if (resStatus === "fail") {
                    status = "fail";
                    break; // Priority status
                }
                if (resStatus === "backlog") {
                    status = "backlog";
                }
            }
            if (status === "pass") passed++;
            else if (status === "fail") fail++;
            else if (status === "backlog") backlog++;
        });

        res.json({ total, passed, fail, backlogs: backlog });
    } catch (err) {
        res.status(500).json({ error: "Failed to calculate dashboard data" });
    }
});

/* =============================================
   new api for search
============================================= */
app.get("/student/search-all", async (req, res) => {
    try {
        const { regno } = req.query;

        if (!regno) {
            return res.status(400).json({ message: "Registration number required" });
        }

        const files = fs.readdirSync(DATA_FOLDER).filter(f => f.endsWith(".csv"));

        let studentData = [];

        for (const file of files) {
            const data = await readCSV(path.join(DATA_FOLDER, file));

            const record = data.find(row => {
                const reg = (row["Registration_No"] || row["Registration No"] || "").toString().trim();
                return reg === regno.trim();
            });

            if (record) {
                const parts = file.replace(".csv", "").split("_");

                studentData.push({
                    ...record,
                    branch: parts[0],
                    batch: parts[1],
                    semester: parts[2]
                });
            }
        }

        if (studentData.length === 0) {
            return res.status(404).json({ message: "Student not found" });
        }

        res.json({ student: studentData });

    } catch (err) {
        console.error(err);
        res.status(500).json({ error: "Search failed" });
    }
});
/* =============================================
   FILE UPLOAD MANAGEMENT
============================================= */

// Configure multer storage for uploaded files
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        // Use consistent formatting with underscores as requested: branch_batch
        const dir = path.join(UPLOADS_FOLDER, `${req.body.branch}_${req.body.batch}`);
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        cb(null, dir);
    },
    filename: (req, file, cb) => {
        cb(null, file.originalname);
    }
});
const upload = multer({ storage });

app.post("/upload", upload.array("files"), async (req, res) => {
    try {
        const { branch, batch, semester } = req.body;
        
        for (const file of req.files) {
            if (file.originalname.endsWith(".csv")) {
                const semSuffix = semester || "sem1"; 
                const newPath = path.join(DATA_FOLDER, `${branch}_${batch}_${semSuffix}.csv`);
                fs.copyFileSync(file.path, newPath);
            }
            
            if (file.originalname.endsWith(".pdf")) {
    const text = await extractPDFText(file.path);
    console.log("PDF TEXT START ----------");
console.log(text.substring(0, 1000)); // first 1000 chars
console.log("PDF TEXT END ------------");

    const detectedSem = detectSemester(text) || semester || "sem1";

    const students = parsePDFStudents(text);

    const filePath = path.join(DATA_FOLDER, `${branch}_${batch}_${detectedSem}.csv`);
    console.log("PARSED STUDENTS:", students);

    // ✅ CASE 1: CSV DOES NOT EXIST → CREATE IT
    if (!fs.existsSync(filePath)) {
        console.log("Creating new CSV from PDF...");

   const newData = students.map(s => ({
    ...s,
    Name: s.name || "From PDF",
}));

        writeCSV(filePath, newData);
    } 
    
    // ✅ CASE 2: CSV EXISTS → UPDATE ONLY
    else {
        console.log("Updating existing CSV from PDF...");
        await updateExistingStudents(branch, batch, students, detectedSem);
    }

    // ✅ SAVE PDF WITH STRUCTURED NAME
    const newPdfPath = path.join(
        UPLOADS_FOLDER,
        `${branch}_${batch}_${detectedSem}.pdf`
    );

    fs.copyFileSync(file.path, newPdfPath);
    }
}
        res.json({ message: "Files processed and data synchronized successfully" });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: "File upload processing failed" });
    }
});

/* =============================================
   BRANCH & BATCH MANAGEMENT
============================================= */
app.get("/branches", async (req, res) => {
    try {
        const branches = JSON.parse(fs.readFileSync(BRANCH_FILE, "utf-8"));
        const dataFiles = fs.readdirSync(DATA_FOLDER).filter(f => f.endsWith('.csv'));
        
        // Initialize sets for each branch to count UNIQUE students
        const branchStudentCounts = {};
        branches.forEach(br => branchStudentCounts[br.id] = new Set());

        for (const file of dataFiles) {
            // Filename format expected: branch_batch_semester.csv (e.g., it_2024_sem1.csv)
            const parts = file.replace('.csv', '').split('_');
            if (parts.length < 2) continue; 

            const fileBranchPrefix = parts[0].toLowerCase();
            
            // IMPROVED MATCHING: Checks ID, Name, and common abbreviations
            const branchObj = branches.find(b => {
                const name = b.name.toLowerCase();
                const id = b.id.toLowerCase();
                return name.includes(fileBranchPrefix) || 
                       id === fileBranchPrefix ||
                       (fileBranchPrefix === 'it' && name.includes('information'));
            });

            if (!branchObj) continue;

            const filePath = path.join(DATA_FOLDER, file);
            const data = await readCSV(filePath);
            const countSet = branchStudentCounts[branchObj.id];

            data.forEach(row => {
                // CASE-INSENSITIVE COLUMN CHECK: Finds the reg number even if headers vary
                const regKey = Object.keys(row).find(k => 
                    k.toLowerCase().replace(/\s/g, '_') === 'registration_no' || 
                    k.toLowerCase() === 'reg_no' ||
                    k.toLowerCase() === 'registration no'
                );
                
                const regValue = regKey ? row[regKey].toString().trim() : null;
                if (regValue) countSet.add(regValue);
            });
        }

        // Map the counts back to the branches
        const updatedBranches = branches.map(br => ({
            ...br,
            students: branchStudentCounts[br.id].size
        }));

        // Save the updated counts so they persist
        fs.writeFileSync(BRANCH_FILE, JSON.stringify(updatedBranches, null, 2));
        res.json(updatedBranches);
    } catch (err) {
        console.error("Enrollment Calculation Error:", err);
        res.status(500).json({ error: "Could not calculate student counts" });
    }
});


app.post("/branches", (req, res) => {
    try {
        const data = JSON.parse(fs.readFileSync(BRANCH_FILE, "utf-8"));
        // Use a simple date-based unique ID, assuming only one admin creates at a time
        const newBranch = { id: Date.now().toString(), name: req.body.name, students: 0, icon: "Monitor" };
        data.push(newBranch);
        fs.writeFileSync(BRANCH_FILE, JSON.stringify(data, null, 2));
        res.json(newBranch);
    } catch (err) {
        res.status(500).json({ error: "Failed to create branch" });
    }
});

app.get("/batches/:branchId", (req, res) => {
    try {
        const data = JSON.parse(fs.readFileSync(BATCH_FILE, "utf-8"));
        const filtered = data.filter(b => b.branchId === req.params.branchId);
        res.json(filtered);
    } catch (err) {
        res.status(500).json({ error: "Failed to fetch batches" });
    }
});

app.post("/batches", (req, res) => {
    try {
        const data = JSON.parse(fs.readFileSync(BATCH_FILE, "utf-8"));
        const newBatch = { id: Date.now().toString(), branchId: req.body.branchId, name: req.body.name };
        data.push(newBatch);
        fs.writeFileSync(BATCH_FILE, JSON.stringify(data, null, 2));
        res.json(newBatch);
    } catch (err) {
        res.status(500).json({ error: "Failed to create batch" });
    }
});

/* =============================================
   START SERVER
============================================= */

// Static file serving for result PDFs
app.use("/uploads", express.static(UPLOADS_FOLDER));

app.listen(PORT, () => {
    console.log(`Result Radar Backend server is fully loaded and running on http://localhost:${PORT}`);
    console.log(`Critical CSV fix is enabled, unique student counts logic is implemented.`);
});