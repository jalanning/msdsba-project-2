// database services, accessbile by DbService methods.

const mysql = require('mysql');
const dotenv = require('dotenv');
const bcrypt = require('bcrypt');

dotenv.config(); // read from .env file

let instance = null; 


// if you use .env to configure
console.log("HOST: " + process.env.HOST);
console.log("DB USER: " + process.env.DB_USER);
console.log("PASSWORD: " + process.env.PASSWORD);
console.log("DATABASE: " + process.env.DATABASE);
console.log("DB PORT: " + process.env.DB_PORT);

const connection = mysql.createConnection({
     host: process.env.HOST,
     user: process.env.DB_USER,        
     password: process.env.PASSWORD,
     database: process.env.DATABASE,
     port: process.env.DB_PORT
});

connection.connect((err) => {
     if(err){
        console.log(err.message);
     }
     console.log('db ' + connection.state);    // to see if the DB is connected or not
});

// the following are database functions, 

class DbService{
    static getDbServiceInstance(){ // only one instance is sufficient
        return instance? instance: new DbService();
    }

  async hashPassword(plainTextPassword) {
      // 10 to 12 salt rounds is optimal for modern security/performance balance
      const saltRounds = 10; 
   
      // Generates salt and hashes the password automatically
      const hashedPassword = await bcrypt.hash(plainTextPassword, saltRounds);
      return hashedPassword;
  }

  async registerUser(username, password, firstname, lastname, credit_card_number, phone_number, address){
         // get the current date and time
      const hashedPassword = await this.hashPassword(password);
      // use await to call an asynchronous function
      const response = await new Promise((resolve, reject) => 
            {
               const query = "INSERT INTO clients (username, password, firstname, lastname, credit_card_number, phone_number, address, signintime) VALUES (?, ?, ?, ?, ?, ?, ?, NULL);";
               connection.query(query, [username, hashedPassword, firstname, lastname, credit_card_number, phone_number, address], (err, result) => {
                  if(err) reject(new Error(err.message));
                  else resolve(result.insertId);
               });
            }
         );
         console.log(response);
         return {
            username: username,
            password: hashedPassword,
            firstname: firstname,
            lastname: lastname,
            credit_card_number: credit_card_number,
            phone_number: phone_number,
            address: address,
         }
   }

   async signInUser(username, password){
      const rows = await new Promise((resolve, reject) => {
         const query = "SELECT password FROM clients WHERE username = ? LIMIT 1;";
         connection.query(query, [username], (err, results) => {
            if(err) reject(new Error(err.message));
            else resolve(results);
         });
      });
      console.log(rows)
      if (rows.length === 0)
         return false;

      const hashedPassword = rows[0].password;
      const passwordMatch = await bcrypt.compare(password, hashedPassword);
      if (!passwordMatch) return false;

      await new Promise((resolve, reject) => {
         const query = "UPDATE clients SET signintime = ? WHERE username = ?;";
         const signinTime = new Date();
         connection.query(query, [signinTime, username], (err, result) => {
            if(err) reject(new Error(err.message));
            else resolve(result);
         });
      });
      console.log('updated signin')
      return true;
   }

   async getAllUsers(){
      // use await to call an asynchronous function
      const response = await new Promise((resolve, reject) => 
         {
            const query = "SELECT * FROM clients;";
            connection.query(query, 
                  (err, results) => {
                        if(err) reject(new Error(err.message));
                        else resolve(results);
                  }
            );
         }
      );

      // console.log("dbServices.js: search result:");
      // console.log(response);  // for debugging to see the result of select
      return response;
   }     
}
module.exports = DbService;
