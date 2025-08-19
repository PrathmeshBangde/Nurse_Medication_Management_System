
const mysql = require('mysql2/promise'); // enable backend to communicate with the database and batabase to communicate with the backend
require('dotenv').config();              // helps to read the database setting

const connection = mysql.createPool({    // it is a group of the database connection which is ready to use so the 
                                         // backend does not need to connect with the database again and again

    host: process.env.DB_HOST || 'localhost',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || 'your_password',
    database: process.env.DB_NAME || 'nurse_medication_management',
});



// Test the database connection
async function testConnection() {          // it check if the connection of the database is done properly or not 
                                           // it shows the message  " database connected successfully "
    try {
        const conn = await connection.getConnection();
        console.log('Database connected successfully!');
        conn.release();
    } catch (error) {
        console.error('Database connection failed:', error);
    }
}

testConnection(); // Call the test function

// Export the connection pool
module.exports = {
    connection,
};
