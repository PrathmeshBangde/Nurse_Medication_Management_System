const express = require('express');
const bodyParser = require('body-parser');
const db = require('./db'); // Importing the database functions
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const cors = require('cors');
require('dotenv').config(); // Load environment variables

const app = express();

// Use CORS middleware
app.use(cors());
Console.log("Prathmesh Bangde");

// Use body-parser middleware
app.use(bodyParser.json());

// Middleware for authenticating JWT tokens
const authenticateToken = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];
    if (!token) return res.sendStatus(401); // Unauthorized

    jwt.verify(token, process.env.JWT_SECRET, (err, user) => {
        if (err) return res.sendStatus(403); // Forbidden
        req.user = user;
        next();
    });
};

// Root route
app.get('/', (req, res) => {
    res.send('Welcome to the Nurse Medication Management System API!');
});

// User registration endpoint
app.post('/register', async (req, res) => {
    try {
        const { username, password, role } = req.body;

        // Check if username already exists
        const existingUserQuery = 'SELECT * FROM users WHERE username = ?';
        const [existingUsers] = await db.connection.query(existingUserQuery, [username]);

        if (existingUsers.length > 0) {
            return res.status(400).json({ message: 'Username already exists' });
        }

        const hashedPassword = await bcrypt.hash(password, 10);

        const query = 'INSERT INTO users (username, password, role) VALUES (?, ?, ?)';
        await db.connection.query(query, [username, hashedPassword, role]);

        res.status(201).json({ message: 'User registered successfully' });
    } catch (error) {
        console.error('Error registering user:', error);
        res.status(500).json({ message: 'Error registering user' });
    }
});

// User login endpoint
app.post('/login', async (req, res) => {
    const { username, password, role } = req.body;

    try {
        const query = 'SELECT * FROM users WHERE username = ?';
        const [results] = await db.connection.query(query, [username]);

        if (results.length === 0) {
            return res.status(401).json({ message: 'Invalid username or password' });
        }

        const user = results[0];

        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) {
            return res.status(401).json({ message: 'Invalid username or password' });
        }

        if (user.role !== role) {
            return res.status(403).json({ message: 'Invalid role selected' });
        }

        const token = jwt.sign({ id: user.id, role: user.role }, process.env.JWT_SECRET, { expiresIn: '1h' });

        res.json({ token, role: user.role });
    } catch (error) {
        console.error('Error during login:', error);
        res.status(500).json({ message: 'Internal Server Error' });
    }
});

// Allocate patient to nurse
const allocatePatientToNurse = async (patientId, nurseId) => {
    await db.connection.query('UPDATE patients SET allocated_nurse_to = ? WHERE id = ?', [nurseId, patientId]);
};

// Allocate patient to doctor
const allocatePatientToDoctor = async (patientId, doctorId) => {
    await db.connection.query('UPDATE patients SET allocated_to = ? WHERE id = ?', [doctorId, patientId]);
};

// Endpoint to allocate a patient (protected route)
app.put('/allocate-patient/:patientId', authenticateToken, async (req, res) => {
    const patientId = req.params.patientId;
    const userId = req.user.id; // The ID of the user who is logged in
    const userRole = req.user.role; // The role of the logged-in user

    try {
        if (userRole === 'nurse') {
            await allocatePatientToNurse(patientId, userId);
            res.status(200).json({ message: 'Patient allocated to nurse successfully' });
        } else if (userRole === 'doctor') {
            await allocatePatientToDoctor(patientId, userId);
            res.status(200).json({ message: 'Patient allocated to doctor successfully' });
        } else {
            res.status(403).json({ message: 'Invalid role' });
        }
    } catch (error) {
        console.error('Error allocating patient:', error);
        res.status(500).json({ message: 'Error allocating patient' });
    }
});

// Get all patients allocated to the doctor or nurse (protected route)
app.get('/patients', authenticateToken, async (req, res) => {
    const userId = req.user.id;
    const userRole = req.user.role;

    try {
        const query = userRole === 'doctor'
            ? 'SELECT * FROM patients WHERE allocated_to = ?'
            : 'SELECT * FROM patients WHERE allocated_nurse_to = ?';

        const [patients] = await db.connection.query(query, [userId]);
        res.json(patients);
    } catch (error) {
        console.error('Error fetching patients:', error);
        res.status(500).send('Server error');
    }
});

// Get individual patient details (protected route)
app.get('/patients/:id', authenticateToken, async (req, res) => {
    const patientId = req.params.id;

    try {
        const [patient] = await db.connection.query('SELECT * FROM patients WHERE id = ? AND (allocated_nurse_to = ? OR allocated_to = ?)', [patientId, req.user.id, req.user.id]);

        if (patient.length === 0) {
            return res.status(404).json({ message: 'Patient not found or not allocated to you' });
        }

        res.json(patient[0]);
    } catch (error) {
        console.error('Error fetching patient details:', error);
        res.status(500).json({ message: 'Error fetching patient details' });
    }
});

// Add a new patient (protected route)
app.post('/patients', authenticateToken, async (req, res) => {
    const { name, dob, gender, contact } = req.body;
    const query = 'INSERT INTO patients (name, dob, gender, contact) VALUES (?, ?, ?, ?)';

    try {
        const [results] = await db.connection.query(query, [name, dob, gender, contact]);
        res.status(201).json({ message: 'Patient added successfully', patientId: results.insertId });
    } catch (error) {
        console.error('Error adding patient:', error);
        return res.status(500).json({ message: error.message });
    }
});

// Update patient information (protected route)
app.put('/patients/:id', authenticateToken, async (req, res) => {
    const patientId = req.params.id;
    const { name, age, condition } = req.body;

    try {
        const sql = "UPDATE patients SET name = ?, age = ?, condition = ? WHERE id = ?";
        const [result] = await db.connection.query(sql, [name, age, condition, patientId]);

        if (result.affectedRows > 0) {
            res.json({ message: "Patient updated successfully" });
        } else {
            res.status(404).json({ message: "Patient not found" });
        }
    } catch (error) {
        console.error('Error updating patient:', error);
        res.status(500).json({ message: "An error occurred while updating the patient." });
    }
});

// Delete a patient (protected route)
app.delete('/patients/:id', authenticateToken, async (req, res) => {
    const { id } = req.params;
    const query = 'DELETE FROM patients WHERE id = ? AND (allocated_nurse_to = ? OR allocated_to = ?)';

    try {
        const [results] = await db.connection.query(query, [id, req.user.id, req.user.id]);

        if (results.affectedRows > 0) {
            res.json({ message: 'Patient deleted successfully' });
        } else {
            res.status(404).json({ message: 'Patient not found or not allocated to you' });
        }
    } catch (error) {
        console.error('Error deleting patient:', error);
        res.status(500).json({ message: 'Error deleting patient' });
    }
});
// In your server (e.g., Node.js with Express)
// Import the connection pool from db.js
const { connection } = require('./db');

// Route to update medication for a patient
// Route to update medication for a specific patient
app.put('/patients/:id/medication', async (req, res) => {
    const patientId = req.params.id;
    const { medication, instructions } = req.body;

    try {
        // Get current medication history
        const [patient] = await connection.query('SELECT medication_history FROM patients WHERE id = ?', [patientId]);

        if (patient.length === 0) {
            return res.status(404).json({ message: 'Patient not found' });
        }

        const currentHistory = JSON.parse(patient[0].medication_history || '[]');
        
        // Create new entry
        const newEntry = {
            medication,
            instructions,
            date: new Date().toISOString(),
        };

        // Add the new entry to the existing history
        currentHistory.push(newEntry);

        // Update the medication and medication_history in the database
        await connection.query('UPDATE patients SET medication_history = ? WHERE id = ?', [JSON.stringify(currentHistory), patientId]);

        res.json({ message: 'Medication updated successfully' });
    } catch (error) {
        console.error('Error updating medication:', error);
        res.status(500).json({ message: 'Internal Server Error' });
    }
});

app.get('/patients/:id', async (req, res) => {
    try {
        const [patient] = await connection.query('SELECT * FROM patients WHERE id = ?', [req.params.id]);
        if (patient.length === 0) {
            return res.status(404).send('Patient not found');
        }

        // Assuming medication_history is a JSON or text column in the database
        res.json(patient[0]);
    } catch (error) {
        console.error('Error fetching patient details:', error);
        res.status(500).json({ message: 'Internal Server Error' });
    }
});

// Route to delete medication history for a specific patient
app.delete('/patients/:id/medication-history', async (req, res) => {
    try {
        const patientId = req.params.id;

        // Update the medication_history column to an empty array or null
        const result = await connection.query('UPDATE patients SET medication_history = ? WHERE id = ?', [JSON.stringify([]), patientId]);

        if (result[0].affectedRows === 0) {
            return res.status(404).send('Patient not found');
        }

        res.json({ message: 'Medication history deleted successfully' });
    } catch (error) {
        console.error('Error deleting medication history:', error);
        res.status(500).json({ message: 'Internal Server Error' });
    }
});

// Middleware to check if the user is a doctor
const isDoctor = (req, res, next) => {
    const token = req.headers['authorization']?.split(' ')[1];
    if (!token) {
        return res.status(403).json({ message: 'Forbidden' });
    }

    // Verify token and get user info
    jwt.verify(token, process.env.JWT_SECRET, (err, user) => {
        if (err || user.role !== 'doctor') {
            return res.status(403).json({ message: 'Forbidden' }); 
        }
        req.user = user;
        next();
    });
};

// Route to update medication for a specific patient, only accessible to doctors
app.put('/patients/:id/medication', isDoctor, async (req, res) => {
    const patientId = req.params.id;
    const { medication, instructions } = req.body;

    try {
        const [patient] = await connection.query('SELECT medication_history FROM patients WHERE id = ?', [patientId]);

        if (patient.length === 0) {
            return res.status(404).json({ message: 'Patient not found' });
        }

        const currentHistory = JSON.parse(patient[0].medication_history || '[]');
        const newEntry = { medication, instructions, date: new Date().toISOString() };

        currentHistory.push(newEntry);
        await connection.query('UPDATE patients SET medication_history = ? WHERE id = ?', [JSON.stringify(currentHistory), patientId]);

        res.json({ message: 'Medication updated successfully' });
    } catch (error) {
        console.error('Error updating medication:', error);
        res.status(500).json({ message: 'Internal Server Error' });
    }
});

// Start the server
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
    console.log("Server is running on http://localhost:${PORT}");
});



const path = require('path');

// Serve frontend files in production
app.use(express.static(path.join(__dirname, '../frontend/build')));

app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, '../frontend/build', 'index.html'));
});
