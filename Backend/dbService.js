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

  async registerUser(email, password, firstname, lastname, credit_card_number, phone_number, address){
         // get the current date and time
      const hashedPassword = await this.hashPassword(password);
      // use await to call an asynchronous function
      const response = await new Promise((resolve, reject) => {
               const query = "INSERT INTO clients (email, password, firstname, lastname, credit_card_number, phone_number, address, signintime) VALUES (?, ?, ?, ?, ?, ?, ?, NULL);";
               connection.query(query, [email, hashedPassword, firstname, lastname, credit_card_number, phone_number, address], (err, result) => {
                  if(err) reject(new Error(err.message));
                  else resolve(result.insertId);
               });
            });
         console.log(response);
         return {
            email: email,
            password: hashedPassword,
            firstname: firstname,
            lastname: lastname,
            credit_card_number: credit_card_number,
            phone_number: phone_number,
            address: address,
         }
   }

   async signInUser(email, password){
      const rows = await new Promise((resolve, reject) => {
         const query = "SELECT id,password FROM clients WHERE email = ? LIMIT 1;";
         connection.query(query, [email], (err, results) => {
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
         const query = "UPDATE clients SET signintime = ? WHERE email = ?;";
         const signinTime = new Date();
         connection.query(query, [signinTime, email], (err, result) => {
            if(err) reject(new Error(err.message));
            else resolve(result);
         });
      });
      console.log('updated signin')
      return rows[0].id; // return the client_id for further use
   }

   async makeRequest(client_id, budget, notes, address, installation_date, rooms = [], photos = []){
      const main_request = await new Promise((resolve, reject) => {
         const query = "INSERT INTO requests (client_id, budget, notes, address, installation_date) VALUES (?, ?, ?, ?, ?);";
         connection.query(query, [client_id, budget, notes, address, installation_date], (err, result) => {
            if(err) reject(new Error(err.message));
            else resolve(result);
         });
      });
      console.log(main_request);
      const request_id = main_request.insertId;
      for (let i = 0; i < rooms.length; i++) {
         const room = rooms[i];
         const room_request = await new Promise((resolve, reject) => {
            const query = "INSERT INTO rooms (request_id, room_type, square_footage, catalog_id, material_current, preference_design, removal_required) VALUES (?, ?, ?, ?, ?, ?, ?);";
            connection.query(query, [request_id, room.room_type, room.square_footage, room.catalog_id, room.material_current, room.preference_design, room.removal_required], (err, result) => {
               if(err) reject(new Error(err.message));
               else resolve(result);
            });
         });
         console.log(room_request);
      }
      console.log('Rooms inserted');

      for (let i = 0; i < photos.length; i++) {
         const photo = photos[i];
         const photo_request = await new Promise((resolve, reject) => {
            const query = "INSERT INTO photos (request_id, photo, photo_number) VALUES (?, ?, ?);";
            connection.query(query, [request_id, photo, i + 1], (err, result) => {
               if(err) reject(new Error(err.message));
               else resolve(result);
            });
         });
         console.log(photo_request);
      }
      console.log('Photos inserted');

      return request_id;
   }

   async getCatalog(){
      const rows = await new Promise((resolve, reject) => {
         const query = "SELECT c.id, c.product_name, f.type_name, m.name, c.color, p.unit_type, c.unit_price, c.product_width_dimension_inches, c.product_length_dimension_inches, c.square_footage_per_unit, c.description FROM catalog c, pricing_units p, floor_types f, manufacturers m WHERE c.floor_type_id = f.id AND c.manufacturer_id = m.id AND c.pricing_unit_id = p.id;";
         connection.query(query, (err, results) => {
            if(err) reject(new Error(err.message));
            else resolve(results);
         });
      });
      return rows;
   }

   async getRequests(){
      const rows = await new Promise((resolve, reject) => {
         const query = "SELECT r.id, c.firstname AS first_name, c.lastname AS last_name, r.budget, r.notes, r.address, r.installation_date FROM requests r JOIN clients c ON r.client_id = c.id ORDER BY r.installation_date ASC, r.id DESC;";
         connection.query(query, (err, results) => {
            if(err) reject(new Error(err.message));
            else resolve(results);
         });
      });
      return rows;
   }
}
module.exports = DbService;
