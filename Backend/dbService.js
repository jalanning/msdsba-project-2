// database services, accessbile by DbService methods.

const mysql = require('mysql');
const dotenv = require('dotenv');
const bcrypt = require('bcrypt');
const MATERIAL_WASTE_PERCENTAGE = 10;
const REMOVAL_RATE_PER_SQUARE_FOOT = 15;
const ORDER_STATUS_TRANSITIONS = {
   scheduled: ['completed', 'cancelled'],
   completed: [],
   cancelled: []
};

dotenv.config(); // read from .env file

let instance = null; 


// if you use .env to configure
console.log("HOST: " + process.env.HOST);
console.log("DB USER: " + process.env.DB_USER);
console.log("DATABASE: " + process.env.DATABASE);
console.log("DB PORT: " + process.env.DB_PORT);

const connection = mysql.createPool({
     host: process.env.HOST,
     user: process.env.DB_USER,        
     password: process.env.PASSWORD,
     database: process.env.DATABASE,
     port: process.env.DB_PORT
});

connection.getConnection((err, dbConnection) => {
     if(err){
        console.log(err.message);
        return;
     }
     console.log('db connected');
     dbConnection.release();
});

// the following are database functions, 

class DbService{
    static getDbServiceInstance(){ // only one instance is sufficient
        return instance? instance: new DbService();
    }

   async getLineItemsForQuoteIds(quoteIds){
      if (quoteIds.length === 0) {
         return new Map();
      }
      const placeholders = quoteIds.map(() => '?').join(', ');
      const rows = await new Promise((resolve, reject) => {
         const query = `SELECT id, quote_id, note, price FROM line_items WHERE quote_id IN (${placeholders}) ORDER BY id;`;
         connection.query(query, quoteIds, (err, results) => {
            if(err) reject(new Error(err.message));
            else resolve(results);
         });
      });
      const lineItemsByQuoteId = new Map();
      for (const row of rows) {
         const quoteId = Number(row.quote_id);
         if (!lineItemsByQuoteId.has(quoteId)) {
            lineItemsByQuoteId.set(quoteId, []);
         }
         lineItemsByQuoteId.get(quoteId).push({id: row.id, note: row.note, price: row.price});
      }
      return lineItemsByQuoteId;
   }

   async getOrders(clientId = null){
      const ownerCondition = clientId === null ? '' : ' AND r.client_id = ?';
      const values = clientId === null ? [] : [clientId];
      const rows = await new Promise((resolve, reject) => {
         const query = `SELECT o.id AS order_id, o.status, DATE_FORMAT(o.install_date, '%Y-%m-%d') AS install_date, DATE_FORMAT(o.completion_date, '%Y-%m-%d') AS completion_date, r.id AS request_id, r.address, c.firstname AS first_name, c.lastname AS last_name, q.id AS quote_id, q.version_number, q.material_cost, q.material_quantity_sqft, q.material_waste_percentage, q.removal_quantity_sqft, q.removal_cost, q.labor_cost, q.misc_cost FROM orders o JOIN client_responses cr ON cr.id = o.client_response_id JOIN quotes q ON q.id = cr.quote_id JOIN anna_request_responses ar ON ar.id = q.request_response_id JOIN requests r ON r.id = ar.request_id JOIN clients c ON c.id = r.client_id WHERE cr.response = 'accepted'${ownerCondition} ORDER BY o.id DESC;`;
         connection.query(query, values, (err, results) => {
            if(err) reject(new Error(err.message));
            else resolve(results);
         });
      });

      const lineItemsByQuoteId = await this.getLineItemsForQuoteIds(rows.map(row => Number(row.quote_id)));
      return rows.map(row => ({
         id: row.order_id,
         status: row.status,
         install_date: row.install_date,
         completion_date: row.completion_date,
         request_id: row.request_id,
         address: row.address,
         first_name: row.first_name,
         last_name: row.last_name,
         quote: {
            id: row.quote_id,
            version_number: row.version_number,
            material_cost: row.material_cost,
            material_quantity_sqft: row.material_quantity_sqft,
            material_waste_percentage: row.material_waste_percentage,
            removal_quantity_sqft: row.removal_quantity_sqft,
            removal_cost: row.removal_cost,
            labor_cost: row.labor_cost,
            misc_cost: row.misc_cost,
            line_items: lineItemsByQuoteId.get(Number(row.quote_id)) || []
         }
      }));
   }

   async updateOrderStatus(orderId, nextStatus){
      const dbConnection = await new Promise((resolve, reject) => {
         connection.getConnection((err, acquiredConnection) => {
            if(err) reject(new Error(err.message));
            else resolve(acquiredConnection);
         });
      });
      const query = (sql, values = []) => new Promise((resolve, reject) => {
         dbConnection.query(sql, values, (err, results) => {
            if(err) reject(new Error(err.message));
            else resolve(results);
         });
      });

      let transactionStarted = false;
      const rollback = async () => {
         await new Promise((resolve, reject) => {
            dbConnection.rollback(err => {
               if(err) reject(new Error(err.message));
               else resolve();
            });
         });
         transactionStarted = false;
      };

      try {
         await new Promise((resolve, reject) => {
            dbConnection.beginTransaction(err => {
               if(err) reject(new Error(err.message));
               else resolve();
            });
         });
         transactionStarted = true;

         const orderRows = await query("SELECT id, status FROM orders WHERE id = ? FOR UPDATE;", [orderId]);
         if (orderRows.length === 0) {
            await rollback();
            return null;
         }

         const currentStatus = orderRows[0].status;
         if (currentStatus === nextStatus) {
            await rollback();
            return {id: orderId, status: currentStatus, unchanged: true};
         }
         const allowedTransitions = Object.prototype.hasOwnProperty.call(ORDER_STATUS_TRANSITIONS, currentStatus)
            ? ORDER_STATUS_TRANSITIONS[currentStatus]
            : [];
         if (!allowedTransitions.includes(nextStatus)) {
            await rollback();
            return {conflict: 'invalid_transition', current_status: currentStatus};
         }

         await query("UPDATE orders SET status = ?, completion_date = CASE WHEN ? = 'completed' THEN NOW() ELSE NULL END WHERE id = ?;", [nextStatus, nextStatus, orderId]);
         await new Promise((resolve, reject) => {
            dbConnection.commit(err => {
               if(err) reject(new Error(err.message));
               else resolve();
            });
         });
         transactionStarted = false;
         return {id: orderId, status: nextStatus};
      } catch (error) {
         if (transactionStarted) {
            await rollback();
         }
         throw error;
      } finally {
         dbConnection.release();
      }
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
         const query = "SELECT r.id, c.firstname AS first_name, c.lastname AS last_name, r.budget, r.notes, r.address, r.installation_date, CASE WHEN ar.response = 'rejected' THEN 'rejected' WHEN q.id IS NULL THEN 'pending' WHEN cr.response IS NULL THEN 'awaiting_client' WHEN cr.response = 'countered' THEN 'awaiting_anna' WHEN cr.response = 'accepted' THEN 'accepted' WHEN cr.response = 'declined' THEN 'declined' ELSE 'pending' END AS status FROM requests r JOIN clients c ON r.client_id = c.id LEFT JOIN (SELECT request_id, MAX(id) AS response_id FROM anna_request_responses GROUP BY request_id) latest_response ON latest_response.request_id = r.id LEFT JOIN anna_request_responses ar ON ar.id = latest_response.response_id LEFT JOIN quotes q ON q.request_response_id = ar.id LEFT JOIN client_responses cr ON cr.quote_id = q.id ORDER BY r.installation_date ASC, r.id DESC;";
         connection.query(query, (err, results) => {
            if(err) reject(new Error(err.message));
            else resolve(results);
         });
      });
      return rows;
   }

   async getClientRequests(clientId){
      const rows = await new Promise((resolve, reject) => {
         const query = "SELECT r.id, r.budget, r.address, DATE_FORMAT(r.installation_date, '%Y-%m-%d') AS installation_date, CASE WHEN ar.response = 'rejected' THEN 'rejected' WHEN q.id IS NULL THEN 'pending' WHEN cr.response IS NULL THEN 'awaiting_client' WHEN cr.response = 'countered' THEN 'awaiting_anna' WHEN cr.response = 'accepted' THEN 'accepted' WHEN cr.response = 'declined' THEN 'declined' ELSE 'pending' END AS status, rr.reason AS rejection_reason, q.id AS quote_id, q.version_number, q.material_cost, q.material_quantity_sqft, q.material_waste_percentage, q.removal_quantity_sqft, q.removal_cost, DATE_FORMAT(q.installation_date, '%Y-%m-%d') AS quote_installation_date, q.labor_cost, q.misc_cost FROM requests r LEFT JOIN (SELECT request_id, MAX(id) AS response_id FROM anna_request_responses GROUP BY request_id) latest_response ON latest_response.request_id = r.id LEFT JOIN anna_request_responses ar ON ar.id = latest_response.response_id LEFT JOIN anna_request_rejection_responses rr ON rr.request_response_id = ar.id LEFT JOIN quotes q ON q.request_response_id = ar.id LEFT JOIN client_responses cr ON cr.quote_id = q.id WHERE r.client_id = ? ORDER BY r.installation_date ASC, r.id DESC;";
         connection.query(query, [clientId], (err, results) => {
            if(err) reject(new Error(err.message));
            else resolve(results);
         });
      });

      const quoteIds = rows.filter(row => row.quote_id !== null).map(row => Number(row.quote_id));
      const lineItemsByQuoteId = await this.getLineItemsForQuoteIds(quoteIds);
      return rows.map(row => {
         const {quote_id, version_number, material_cost, material_quantity_sqft, material_waste_percentage, removal_quantity_sqft, removal_cost, quote_installation_date, labor_cost, misc_cost, rejection_reason, ...request} = row;
         return {
            ...request,
            rejection: rejection_reason === null ? null : {reason: rejection_reason},
            quote: quote_id === null ? null : {id: quote_id, version_number, material_cost, material_quantity_sqft, material_waste_percentage, removal_quantity_sqft, removal_cost, installation_date: quote_installation_date, labor_cost, misc_cost, line_items: lineItemsByQuoteId.get(Number(quote_id)) || []}
         };
      });
   }

   async getRequestDetails(requestId, clientId = null){
      const requestRows = await new Promise((resolve, reject) => {
         const ownerCondition = clientId === null ? '' : ' AND r.client_id = ?';
         const query = `SELECT r.id, c.firstname AS first_name, c.lastname AS last_name, r.budget, r.notes, r.address, DATE_FORMAT(r.installation_date, '%Y-%m-%d') AS installation_date FROM requests r JOIN clients c ON r.client_id = c.id WHERE r.id = ?${ownerCondition} LIMIT 1;`;
         const values = clientId === null ? [requestId] : [requestId, clientId];
         connection.query(query, values, (err, results) => {
            if(err) reject(new Error(err.message));
            else resolve(results);
         });
      });

      if (requestRows.length === 0) {
         return null;
      }

      const rooms = await new Promise((resolve, reject) => {
         const query = "SELECT r.id, r.room_type, r.square_footage, r.material_current, r.preference_design, r.removal_required, c.id AS product_id, c.product_name, f.type_name, m.name AS manufacturer_name, c.color, p.unit_type, c.unit_price, c.product_width_dimension_inches, c.product_length_dimension_inches, c.square_footage_per_unit, c.description FROM rooms r LEFT JOIN catalog c ON r.catalog_id = c.id LEFT JOIN floor_types f ON c.floor_type_id = f.id LEFT JOIN manufacturers m ON c.manufacturer_id = m.id LEFT JOIN pricing_units p ON c.pricing_unit_id = p.id WHERE r.request_id = ? ORDER BY r.id;";
         connection.query(query, [requestId], (err, results) => {
            if(err) reject(new Error(err.message));
            else resolve(results);
         });
      });

      const rejectionRows = await new Promise((resolve, reject) => {
         const query = "SELECT rr.reason, DATE_FORMAT(ar.date, '%Y-%m-%d %H:%i:%s') AS rejected_at FROM anna_request_responses ar JOIN anna_request_rejection_responses rr ON rr.request_response_id = ar.id WHERE ar.request_id = ? AND ar.response = 'rejected' ORDER BY ar.id DESC LIMIT 1;";
         connection.query(query, [requestId], (err, results) => {
            if(err) reject(new Error(err.message));
            else resolve(results);
         });
      });

      const quoteRows = await new Promise((resolve, reject) => {
         const query = "SELECT q.id, q.version_number, q.material_cost, q.material_quantity_sqft, q.material_waste_percentage, q.removal_quantity_sqft, q.removal_cost, DATE_FORMAT(q.installation_date, '%Y-%m-%d') AS quote_installation_date, q.labor_cost, q.misc_cost, DATE_FORMAT(ar.date, '%Y-%m-%d %H:%i:%s') AS created_at, cr.response AS client_response, DATE_FORMAT(cr.date, '%Y-%m-%d %H:%i:%s') AS client_response_date, cp.id AS counter_proposal_id, cp.note AS counter_note, cp.material_cost AS counter_material_cost, cp.material_quantity_sqft AS counter_material_quantity_sqft, cp.removal_quantity_sqft AS counter_removal_quantity_sqft, DATE_FORMAT(cp.installation_date, '%Y-%m-%d') AS counter_installation_date, cp.labor_cost AS counter_labor_cost, cp.misc_cost AS counter_misc_cost FROM quotes q JOIN anna_request_responses ar ON q.request_response_id = ar.id LEFT JOIN client_responses cr ON cr.quote_id = q.id LEFT JOIN counter_proposals cp ON cp.client_response_id = cr.id WHERE ar.request_id = ? AND ar.response = 'quoted' ORDER BY q.version_number, q.id;";
         connection.query(query, [requestId], (err, results) => {
            if(err) reject(new Error(err.message));
            else resolve(results);
         });
      });

      const lineItemsByQuoteId = await this.getLineItemsForQuoteIds(quoteRows.map(row => Number(row.id)));
      const rejection = rejectionRows[0] || null;
      const quoteHistory = quoteRows.map(row => ({
         id: row.id,
         version_number: row.version_number,
         material_cost: row.material_cost,
         material_quantity_sqft: row.material_quantity_sqft,
         material_waste_percentage: row.material_waste_percentage,
         removal_quantity_sqft: row.removal_quantity_sqft,
         removal_cost: row.removal_cost,
         installation_date: row.quote_installation_date,
         labor_cost: row.labor_cost,
         misc_cost: row.misc_cost,
         line_items: lineItemsByQuoteId.get(Number(row.id)) || [],
         created_at: row.created_at,
         client_response: row.client_response === null ? null : {
            response: row.client_response,
            date: row.client_response_date
         },
         counter_proposal: row.counter_proposal_id === null ? null : {
            id: row.counter_proposal_id,
            note: row.counter_note,
            material_cost: row.counter_material_cost,
            material_quantity_sqft: row.counter_material_quantity_sqft,
            removal_quantity_sqft: row.counter_removal_quantity_sqft,
            installation_date: row.counter_installation_date,
            labor_cost: row.counter_labor_cost,
            misc_cost: row.counter_misc_cost
         }
      }));
      const currentQuote = quoteHistory[quoteHistory.length - 1] || null;
      let status = 'pending';
      if (rejection) {
         status = 'rejected';
      } else if (currentQuote && !currentQuote.client_response) {
         status = 'awaiting_client';
      } else if (currentQuote && currentQuote.client_response.response === 'countered') {
         status = 'awaiting_anna';
      } else if (currentQuote && currentQuote.client_response.response === 'accepted') {
         status = 'accepted';
      } else if (currentQuote && currentQuote.client_response.response === 'declined') {
         status = 'declined';
      }

      const quote = currentQuote ? {
         id: currentQuote.id,
         version_number: currentQuote.version_number,
         material_cost: currentQuote.material_cost,
         material_quantity_sqft: currentQuote.material_quantity_sqft,
         material_waste_percentage: currentQuote.material_waste_percentage,
         removal_quantity_sqft: currentQuote.removal_quantity_sqft,
         removal_cost: currentQuote.removal_cost,
         installation_date: currentQuote.installation_date,
         labor_cost: currentQuote.labor_cost,
         misc_cost: currentQuote.misc_cost,
         line_items: currentQuote.line_items
      } : null;
      return {
         request: requestRows[0],
         status,
         rooms: rooms.map(room => {
            const {product_id, product_name, type_name, manufacturer_name, color, unit_type, unit_price, product_width_dimension_inches, product_length_dimension_inches, square_footage_per_unit, description, ...roomDetails} = room;
            return {
               ...roomDetails,
               product: product_id === null ? null : {
                  id: product_id,
                  product_name,
                  type_name,
                  manufacturer_name,
                  color,
                  unit_type,
                  unit_price,
                  product_width_dimension_inches,
                  product_length_dimension_inches,
                  square_footage_per_unit,
                  description
               }
            };
         }),
         rejection,
         quote,
         quoteHistory,
         counterProposal: status === 'awaiting_anna' ? currentQuote.counter_proposal : null
      };
   }

   async createQuote(requestId, materialCost, materialQuantity, removalQuantity, laborCost, miscCost, installationDate, expectedVersion, lineItems = []){
      const dbConnection = await new Promise((resolve, reject) => {
         connection.getConnection((err, acquiredConnection) => {
            if(err) reject(new Error(err.message));
            else resolve(acquiredConnection);
         });
      });
      const query = (sql, values = []) => new Promise((resolve, reject) => {
         dbConnection.query(sql, values, (err, results) => {
            if(err) reject(new Error(err.message));
            else resolve(results);
         });
      });

      let transactionStarted = false;
      const rollback = async () => {
         await new Promise((resolve, reject) => {
            dbConnection.rollback(err => {
               if(err) reject(new Error(err.message));
               else resolve();
            });
         });
         transactionStarted = false;
      };

      try {
         await new Promise((resolve, reject) => {
            dbConnection.beginTransaction(err => {
               if(err) reject(new Error(err.message));
               else resolve();
            });
         });
         transactionStarted = true;

         const requestRows = await query("SELECT id FROM requests WHERE id = ? FOR UPDATE;", [requestId]);
         if (requestRows.length === 0) {
            await rollback();
            return null;
         }

         const existingRejection = await query("SELECT id FROM anna_request_responses WHERE request_id = ? AND response = 'rejected' LIMIT 1;", [requestId]);
         if (existingRejection.length > 0) {
            await rollback();
            return {conflict: 'already_rejected'};
         }

         const currentQuoteRows = await query("SELECT q.id, q.version_number, cr.response AS client_response, cp.id AS counter_proposal_id FROM quotes q JOIN anna_request_responses ar ON q.request_response_id = ar.id LEFT JOIN client_responses cr ON cr.quote_id = q.id LEFT JOIN counter_proposals cp ON cp.client_response_id = cr.id WHERE ar.request_id = ? ORDER BY q.version_number DESC, q.id DESC LIMIT 1;", [requestId]);
         const currentQuote = currentQuoteRows[0] || null;
         const currentVersion = currentQuote ? Number(currentQuote.version_number) : 0;
         if (currentVersion !== expectedVersion) {
            await rollback();
            return {conflict: 'stale_version'};
         }

         let counterProposalId = null;
         if (currentQuote) {
            if (currentQuote.client_response !== 'countered' || currentQuote.counter_proposal_id === null) {
               await rollback();
               return {conflict: 'not_awaiting_anna'};
            }

            const existingAnswer = await query("SELECT id FROM anna_request_responses WHERE counter_proposal_id = ? LIMIT 1;", [currentQuote.counter_proposal_id]);
            if (existingAnswer.length > 0) {
               await rollback();
               return {conflict: 'counter_already_answered'};
            }
            counterProposalId = currentQuote.counter_proposal_id;
         } else {
            const existingResponses = await query("SELECT id FROM anna_request_responses WHERE request_id = ? LIMIT 1;", [requestId]);
            if (existingResponses.length > 0) {
               await rollback();
               return {conflict: 'invalid_quote_state'};
            }
         }

         const responseResult = await query("INSERT INTO anna_request_responses (request_id, date, response, counter_proposal_id) VALUES (?, NOW(), 'quoted', ?);", [requestId, counterProposalId]);
         const nextVersion = currentVersion + 1;
         const removalCost = Number((removalQuantity * REMOVAL_RATE_PER_SQUARE_FOOT).toFixed(2));
         const quoteResult = await query("INSERT INTO quotes (request_response_id, material_cost, material_quantity_sqft, material_waste_percentage, removal_quantity_sqft, removal_cost, installation_date, labor_cost, misc_cost, version_number) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);", [responseResult.insertId, materialCost, materialQuantity, MATERIAL_WASTE_PERCENTAGE, removalQuantity, removalCost, installationDate, laborCost, miscCost, nextVersion]);
         const insertedLineItems = [];
         for (const item of lineItems) {
            const lineItemResult = await query("INSERT INTO line_items (quote_id, note, price) VALUES (?, ?, ?);", [quoteResult.insertId, item.note, item.price]);
            insertedLineItems.push({id: lineItemResult.insertId, note: item.note, price: item.price});
         }

         await new Promise((resolve, reject) => {
            dbConnection.commit(err => {
               if(err) reject(new Error(err.message));
               else resolve();
            });
         });
         transactionStarted = false;

         return {id: quoteResult.insertId, version_number: nextVersion, material_cost: materialCost, material_quantity_sqft: materialQuantity, material_waste_percentage: MATERIAL_WASTE_PERCENTAGE, removal_quantity_sqft: removalQuantity, removal_cost: removalCost, installation_date: installationDate, labor_cost: laborCost, misc_cost: miscCost, line_items: insertedLineItems};
      } catch (error) {
         if (transactionStarted) {
            await rollback();
         }
         throw error;
      } finally {
         dbConnection.release();
      }
   }

   async respondToQuote(requestId, clientId, quoteId, response, counterProposal = {}){
      const dbConnection = await new Promise((resolve, reject) => {
         connection.getConnection((err, acquiredConnection) => {
            if(err) reject(new Error(err.message));
            else resolve(acquiredConnection);
         });
      });
      const query = (sql, values = []) => new Promise((resolve, reject) => {
         dbConnection.query(sql, values, (err, results) => {
            if(err) reject(new Error(err.message));
            else resolve(results);
         });
      });

      let transactionStarted = false;
      const rollback = async () => {
         await new Promise((resolve, reject) => {
            dbConnection.rollback(err => {
               if(err) reject(new Error(err.message));
               else resolve();
            });
         });
         transactionStarted = false;
      };

      try {
         await new Promise((resolve, reject) => {
            dbConnection.beginTransaction(err => {
               if(err) reject(new Error(err.message));
               else resolve();
            });
         });
         transactionStarted = true;

         const requestRows = await query("SELECT id FROM requests WHERE id = ? AND client_id = ? FOR UPDATE;", [requestId, clientId]);
         if (requestRows.length === 0) {
            await rollback();
            return null;
         }

         const currentQuoteRows = await query("SELECT q.id, DATE_FORMAT(q.installation_date, '%Y-%m-%d') AS installation_date FROM quotes q JOIN anna_request_responses ar ON q.request_response_id = ar.id WHERE ar.request_id = ? AND ar.response = 'quoted' ORDER BY q.version_number DESC, q.id DESC LIMIT 1;", [requestId]);
         if (currentQuoteRows.length === 0 || Number(currentQuoteRows[0].id) !== quoteId) {
            await rollback();
            return {conflict: 'stale_quote'};
         }

         const existingResponse = await query("SELECT id FROM client_responses WHERE quote_id = ? LIMIT 1;", [quoteId]);
         if (existingResponse.length > 0) {
            await rollback();
            return {conflict: 'already_responded'};
         }

         const responseResult = await query("INSERT INTO client_responses (quote_id, response, date) VALUES (?, ?, NOW());", [quoteId, response]);
         let counterProposalId = null;
         let orderId = null;

         if (response === 'countered') {
            const proposalResult = await query("INSERT INTO counter_proposals (client_response_id, note, material_cost, material_quantity_sqft, removal_quantity_sqft, installation_date, labor_cost, misc_cost, date) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW());", [
               responseResult.insertId,
               counterProposal.note,
               counterProposal.material_cost,
               counterProposal.material_quantity_sqft,
               counterProposal.removal_quantity_sqft,
               counterProposal.installation_date,
               counterProposal.labor_cost,
               counterProposal.misc_cost
            ]);
            counterProposalId = proposalResult.insertId;
         } else if (response === 'accepted') {
            const orderResult =             await query("INSERT INTO orders (client_response_id, install_date) VALUES (?, ?);", [
               responseResult.insertId,
               currentQuoteRows[0].installation_date ? `${currentQuoteRows[0].installation_date} 00:00:00` : null
            ]);
            orderId = orderResult.insertId;
         }

         await new Promise((resolve, reject) => {
            dbConnection.commit(err => {
               if(err) reject(new Error(err.message));
               else resolve();
            });
         });
         transactionStarted = false;

         return {response, counter_proposal_id: counterProposalId, order_id: orderId};
      } catch (error) {
         if (transactionStarted) {
            await rollback();
         }
         throw error;
      } finally {
         dbConnection.release();
      }
   }

   async rejectRequest(requestId, reason){
      const dbConnection = await new Promise((resolve, reject) => {
         connection.getConnection((err, acquiredConnection) => {
            if(err) reject(new Error(err.message));
            else resolve(acquiredConnection);
         });
      });
      const query = (sql, values = []) => new Promise((resolve, reject) => {
         dbConnection.query(sql, values, (err, results) => {
            if(err) reject(new Error(err.message));
            else resolve(results);
         });
      });

      let transactionStarted = false;
      try {
         await new Promise((resolve, reject) => {
            dbConnection.beginTransaction(err => {
               if(err) reject(new Error(err.message));
               else resolve();
            });
         });
         transactionStarted = true;

         const requestRows = await query("SELECT id FROM requests WHERE id = ? FOR UPDATE;", [requestId]);
         if (requestRows.length === 0) {
            await new Promise((resolve, reject) => {
               dbConnection.rollback(err => {
                  if(err) reject(new Error(err.message));
                  else resolve();
               });
            });
            transactionStarted = false;
            return null;
         }

         const existingRejection = await query("SELECT ar.id FROM anna_request_responses ar JOIN anna_request_rejection_responses rr ON rr.request_response_id = ar.id WHERE ar.request_id = ? AND ar.response = 'rejected' LIMIT 1;", [requestId]);
         if (existingRejection.length > 0) {
            await new Promise((resolve, reject) => {
               dbConnection.rollback(err => {
                  if(err) reject(new Error(err.message));
                  else resolve();
               });
            });
            transactionStarted = false;
            return {conflict: 'already_rejected'};
         }

         const existingQuote = await query("SELECT q.id FROM quotes q JOIN anna_request_responses ar ON q.request_response_id = ar.id WHERE ar.request_id = ? LIMIT 1;", [requestId]);
         if (existingQuote.length > 0) {
            await new Promise((resolve, reject) => {
               dbConnection.rollback(err => {
                  if(err) reject(new Error(err.message));
                  else resolve();
               });
            });
            transactionStarted = false;
            return {conflict: 'quote_already_created'};
         }

         const responseResult = await query("INSERT INTO anna_request_responses (request_id, date, response) VALUES (?, NOW(), 'rejected');", [requestId]);
         await query("INSERT INTO anna_request_rejection_responses (request_response_id, reason) VALUES (?, ?);", [responseResult.insertId, reason]);

         await new Promise((resolve, reject) => {
            dbConnection.commit(err => {
               if(err) reject(new Error(err.message));
               else resolve();
            });
         });
         transactionStarted = false;

         return {response: 'rejected', reason};
      } catch (error) {
         if (transactionStarted) {
            await new Promise((resolve, reject) => {
               dbConnection.rollback(err => {
                  if(err) reject(new Error(err.message));
                  else resolve();
               });
            });
         }
         throw error;
      } finally {
         dbConnection.release();
      }
   }
}
module.exports = DbService;
