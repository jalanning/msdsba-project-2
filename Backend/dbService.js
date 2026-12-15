// database services, accessbile by DbService methods.

const mysql = require('mysql');
const dotenv = require('dotenv');
const bcrypt = require('bcrypt');
const crypto = require('crypto');
const {getPhotoMimeType} = require('./photoUtils');
const ORDER_STATUS_TRANSITIONS = {
   scheduled: ['in_progress', 'completed', 'cancelled'],
   in_progress: ['completed', 'cancelled'],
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

/**
 * Formats bound SQL parameter values safely for live terminal inspection,
 * replacing binary Buffers and overly long strings with compact summaries.
 */
function formatSqlParam(value) {
   if (Buffer.isBuffer(value)) {
      return `<Buffer ${value.length} bytes>`;
   }
   if (typeof value === 'string' && value.length > 120) {
      return `${value.slice(0, 117)}...`;
   }
   if (Array.isArray(value)) {
      return value.map(formatSqlParam);
   }
   return value;
}

/**
 * Logs SQL statements executed on a pooled connection when LOG_SQL=true.
 * Attaches once per new physical connection so both pool.query() and
 * manual getConnection() transactions are logged exactly once.
 */
function attachSqlLogger(pool) {
   if (process.env.LOG_SQL !== 'true') {
      return;
   }
   console.log('SQL query logging enabled (LOG_SQL=true)');
   pool.on('connection', dbConn => {
      const originalQuery = dbConn.query.bind(dbConn);
      dbConn.query = function loggedQuery(...args) {
         const first = args[0];
         const rawSql = typeof first === 'string'
            ? first
            : (first && typeof first.sql === 'string' ? first.sql : '');
         const rawValues = typeof first === 'string'
            ? (Array.isArray(args[1]) ? args[1] : undefined)
            : (first && Array.isArray(first.values) ? first.values : undefined);
         if (rawSql) {
            const compactSql = rawSql.replace(/\s+/g, ' ').trim();
            const timestamp = new Date().toLocaleTimeString('en-US', { hour12: false });
            const paramSuffix = rawValues && rawValues.length > 0
               ? ` | params: ${JSON.stringify(formatSqlParam(rawValues))}`
               : '';
            console.log(`[SQL ${timestamp}] ${compactSql}${paramSuffix}`);
         }
         return originalQuery(...args);
      };
   });
}

attachSqlLogger(connection);

function queryPool(sql, values = []) {
   return new Promise((resolve, reject) => {
      connection.query(sql, values, (err, results) => {
         if(err) reject(new Error(err.message));
         else resolve(results);
      });
   });
}

async function withTransaction(work) {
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
      const result = await work(query);
      await new Promise((resolve, reject) => {
         dbConnection.commit(err => {
            if(err) reject(new Error(err.message));
            else resolve();
         });
      });
      transactionStarted = false;
      return result;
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

   async getDashboardBestCustomers(){
      return queryPool(`
         SELECT
            CONCAT(c.firstname, ' ', c.lastname) AS Client,
            COUNT(DISTINCT o.id) AS CompletedProjects,
            SUM(p.amount) AS TotalAmountPaid
         FROM clients c
         JOIN requests r ON r.client_id = c.id
         JOIN anna_request_responses ar ON ar.request_id = r.id
         JOIN quotes q ON q.request_response_id = ar.id
         JOIN client_responses cr ON cr.quote_id = q.id AND cr.response = 'accepted'
         JOIN orders o ON o.client_response_id = cr.id AND o.status = 'completed'
         JOIN bills b ON b.order_id = o.id AND b.status = 'paid'
         JOIN payments p ON p.bill_id = b.id AND p.status = 'succeeded'
         GROUP BY c.id, c.firstname, c.lastname
         ORDER BY TotalAmountPaid DESC, Client;
      `);
   }

   async getDashboardWindowShoppers(){
      return queryPool(`
         SELECT
            CONCAT(c.firstname, ' ', c.lastname) AS Client,
            COUNT(DISTINCT r.id) AS FlooringRequests
         FROM clients c
         JOIN requests r ON r.client_id = c.id
         GROUP BY c.id, c.firstname, c.lastname
         HAVING COUNT(DISTINCT r.id) >= 3
            AND NOT EXISTS (
               SELECT 1
               FROM requests accepted_request
               JOIN anna_request_responses accepted_ar ON accepted_ar.request_id = accepted_request.id
               JOIN quotes accepted_q ON accepted_q.request_response_id = accepted_ar.id
               JOIN client_responses accepted_cr
                  ON accepted_cr.quote_id = accepted_q.id
                  AND accepted_cr.response = 'accepted'
               WHERE accepted_request.client_id = c.id
            )
         ORDER BY FlooringRequests DESC, Client;
      `);
   }

   async getDashboardMonthlySales(year, month){
      const monthStart = `${year}-${String(month).padStart(2, '0')}-01`;
      return queryPool(`
         SELECT
            CONCAT(c.firstname, ' ', c.lastname) AS Client,
            q.id AS QuoteNumber,
            o.id AS ProjectNumber,
            COALESCE(
               GROUP_CONCAT(DISTINCT ca.product_name ORDER BY ca.product_name SEPARATOR ', '),
               'Flooring installation'
            ) AS FlooringProject,
            DATE_FORMAT(cr.date, '%Y-%m-%d %H:%i') AS AcceptedDate,
            q.final_estimated_total AS QuotedAmount,
            DATE_FORMAT(q.installation_date, '%Y-%m-%d') AS ScheduledInstallationDate
         FROM client_responses cr
         JOIN quotes q ON q.id = cr.quote_id
         JOIN anna_request_responses ar ON ar.id = q.request_response_id
         JOIN requests r ON r.id = ar.request_id
         JOIN clients c ON c.id = r.client_id
         LEFT JOIN orders o ON o.client_response_id = cr.id
         LEFT JOIN line_items li ON li.quote_id = q.id AND li.category = 'material'
         LEFT JOIN catalog ca ON ca.id = li.catalog_id
         WHERE cr.response = 'accepted'
            AND cr.date >= ?
            AND cr.date < DATE_ADD(?, INTERVAL 1 MONTH)
         GROUP BY c.id, c.firstname, c.lastname, q.id, o.id,
            cr.date, q.final_estimated_total, q.installation_date
         ORDER BY cr.date DESC, q.id DESC;
      `, [monthStart, monthStart]);
   }

   async getDashboardInactiveClients(){
      return queryPool(`
         SELECT
            CONCAT(c.firstname, ' ', c.lastname) AS Client,
            c.email AS Email
         FROM clients c
         WHERE NOT EXISTS (
            SELECT 1 FROM requests r WHERE r.client_id = c.id
         )
         ORDER BY Client;
      `);
   }

   async getDashboardLargestProjects(){
      return queryPool(`
         WITH completed_project_areas AS (
            SELECT
               o.id AS order_id,
               o.client_response_id,
               o.completion_date,
               SUM(omu.actual_installed_sqft) AS total_installed_sqft
            FROM orders o
            JOIN order_material_usage omu ON omu.order_id = o.id
            WHERE o.status = 'completed'
            GROUP BY o.id, o.client_response_id, o.completion_date
         )
         SELECT
            CONCAT(c.firstname, ' ', c.lastname) AS Client,
            o.id AS ProjectNumber,
            cpa.total_installed_sqft AS TotalSquareFootage,
            DATE_FORMAT(o.completion_date, '%Y-%m-%d') AS CompletionDate,
            q.final_estimated_total AS TotalProjectPrice
         FROM completed_project_areas cpa
         JOIN orders o ON o.id = cpa.order_id
         JOIN client_responses cr ON cr.id = o.client_response_id
         JOIN quotes q ON q.id = cr.quote_id
         JOIN anna_request_responses ar ON ar.id = q.request_response_id
         JOIN requests r ON r.id = ar.request_id
         JOIN clients c ON c.id = r.client_id
         WHERE cpa.total_installed_sqft = (
            SELECT MAX(total_installed_sqft) FROM completed_project_areas
         )
         ORDER BY o.id;
      `);
   }

   async getDashboardPopularMaterials(){
      return queryPool(`
         SELECT
            c.product_name AS FlooringProduct,
            COALESCE(SUM(omu.actual_installed_sqft), 0) AS TotalInstalledSquareFootage
         FROM catalog c
         LEFT JOIN line_items li
            ON li.catalog_id = c.id
            AND li.category = 'material'
         LEFT JOIN order_material_usage omu ON omu.line_item_id = li.id
         GROUP BY c.id, c.product_name
         ORDER BY TotalInstalledSquareFootage DESC, FlooringProduct;
      `);
   }

   async getDashboardMaterialCostAnalysis(){
      return queryPool(`
         SELECT
            CONCAT(c.firstname, ' ', c.lastname) AS Client,
            ca.product_name AS Product,
            o.id AS ProjectNumber,
            li.catalog_square_footage_per_unit * li.quantity AS EstimatedQuantity,
            omu.actual_material_sqft AS ActualQuantityUsed,
            ROUND(
               (omu.actual_material_sqft
                  - li.catalog_square_footage_per_unit * li.quantity)
               / (li.catalog_square_footage_per_unit * li.quantity) * 100,
               2
            ) AS PercentageDifference,
            ROUND(
               (omu.actual_material_sqft
                  - li.catalog_square_footage_per_unit * li.quantity)
               * ca.unit_price / ca.square_footage_per_unit,
               2
            ) AS AdditionalMaterialCost
         FROM clients c
         JOIN requests r ON r.client_id = c.id
         JOIN anna_request_responses ar ON ar.request_id = r.id
         JOIN quotes q ON q.request_response_id = ar.id
         JOIN client_responses cr ON cr.quote_id = q.id AND cr.response = 'accepted'
         JOIN orders o ON o.client_response_id = cr.id AND o.status = 'completed'
         JOIN line_items li ON li.quote_id = q.id AND li.category = 'material'
         JOIN catalog ca ON ca.id = li.catalog_id
         JOIN order_material_usage omu
            ON omu.order_id = o.id AND omu.line_item_id = li.id
         WHERE omu.actual_material_sqft
            >= li.catalog_square_footage_per_unit * li.quantity * 1.10
         ORDER BY PercentageDifference DESC, Client;
      `);
   }

   async getDashboardOverdueBills(){
      return queryPool(`
         SELECT
            CONCAT(c.firstname, ' ', c.lastname) AS Client,
            b.id AS BillNumber,
            DATE_FORMAT(b.issued_at, '%Y-%m-%d %H:%i') AS BillDate,
            b.total AS AmountDue,
            DATEDIFF(CURDATE(), DATE(b.issued_at)) AS DaysOutstanding
         FROM bills b
         JOIN orders o ON o.id = b.order_id
         JOIN client_responses cr ON cr.id = o.client_response_id AND cr.response = 'accepted'
         JOIN quotes q ON q.id = cr.quote_id
         JOIN anna_request_responses ar ON ar.id = q.request_response_id
         JOIN requests r ON r.id = ar.request_id
         JOIN clients c ON c.id = r.client_id
         WHERE b.status IN ('issued', 'disputed')
            AND b.issued_at < DATE_SUB(NOW(), INTERVAL 7 DAY)
            AND NOT EXISTS (
               SELECT 1
               FROM payments p
               WHERE p.bill_id = b.id AND p.status = 'succeeded'
            )
         ORDER BY b.issued_at, b.id;
      `);
   }

   async getDashboardProblemCustomers(){
      return queryPool(`
         WITH latestBillVersion AS (
            SELECT MAX(version_number) AS version_number, order_id
            FROM bills
            GROUP BY order_id
         ),
         successfulPayments AS (
            SELECT bill_id, MIN(paid_at) AS paid_at
            FROM payments
            WHERE status = 'succeeded'
            GROUP BY bill_id
         ),
         billHistory AS (
            SELECT
               c.id AS client_id,
               c.firstname,
               c.lastname,
               b.issued_at,
               b.status,
               sp.paid_at
            FROM bills b
            JOIN latestBillVersion lbv
               ON lbv.order_id = b.order_id
               AND lbv.version_number = b.version_number
            JOIN orders o ON o.id = b.order_id
            JOIN client_responses cr ON cr.id = o.client_response_id AND cr.response = 'accepted'
            JOIN quotes q ON q.id = cr.quote_id
            JOIN anna_request_responses ar ON ar.id = q.request_response_id
            JOIN requests r ON r.id = ar.request_id
            JOIN clients c ON c.id = r.client_id
            LEFT JOIN successfulPayments sp ON sp.bill_id = b.id
         )
         SELECT
            CONCAT(firstname, ' ', lastname) AS Client,
            COUNT(*) AS OverdueBills
         FROM billHistory
         WHERE (
            paid_at >= DATE_ADD(issued_at, INTERVAL 7 DAY)
            OR (
               paid_at IS NULL
               AND status IN ('issued', 'disputed')
               AND NOW() >= DATE_ADD(issued_at, INTERVAL 7 DAY)
            )
         )
         GROUP BY client_id, firstname, lastname
         HAVING COUNT(*) >= 2
            AND SUM(
               CASE
                  WHEN paid_at >= DATE_ADD(issued_at, INTERVAL 7 DAY)
                     AND paid_at <= DATE_ADD(issued_at, INTERVAL 14 DAY)
                  THEN 1
                  ELSE 0
               END
            ) = 0
         ORDER BY OverdueBills DESC, Client;
      `);
   }

   async getDashboardExcellentCustomers(){
      return queryPool(`
         WITH latestBillVersion AS (
            SELECT MAX(version_number) AS version_number, order_id
            FROM bills
            GROUP BY order_id
         ),
         successfulPayments AS (
            SELECT
               bill_id,
               MIN(paid_at) AS paid_at,
               SUM(amount) AS amount_paid
            FROM payments
            WHERE status = 'succeeded'
            GROUP BY bill_id
         )
         SELECT
            CONCAT(c.firstname, ' ', c.lastname) AS Client,
            COUNT(*) AS NumberOfBills,
            SUM(sp.amount_paid) AS TotalAmountPaid,
            ROUND(
               AVG(TIMESTAMPDIFF(SECOND, b.issued_at, sp.paid_at) / 3600),
               2
            ) AS AveragePaymentTimeHours
         FROM bills b
         JOIN latestBillVersion lbv
            ON lbv.order_id = b.order_id
            AND lbv.version_number = b.version_number
         JOIN orders o ON o.id = b.order_id
         JOIN client_responses cr ON cr.id = o.client_response_id AND cr.response = 'accepted'
         JOIN quotes q ON q.id = cr.quote_id
         JOIN anna_request_responses ar ON ar.id = q.request_response_id
         JOIN requests r ON r.id = ar.request_id
         JOIN clients c ON c.id = r.client_id
         LEFT JOIN successfulPayments sp ON sp.bill_id = b.id
         GROUP BY c.id, c.firstname, c.lastname
         HAVING COUNT(*) >= 1
            AND COUNT(*) = SUM(
               CASE
                  WHEN b.status = 'paid'
                     AND sp.paid_at IS NOT NULL
                     AND sp.paid_at >= b.issued_at
                     AND sp.paid_at <= DATE_ADD(b.issued_at, INTERVAL 24 HOUR)
                  THEN 1
                  ELSE 0
               END
            )
         ORDER BY NumberOfBills DESC, Client;
      `);
   }

   async getLineItemsForQuoteIds(quoteIds){
      if (quoteIds.length === 0) {
         return new Map();
      }
      const placeholders = quoteIds.map(() => '?').join(', ');
      const rows = await new Promise((resolve, reject) => {
         const query = `
            SELECT
               li.id,
               li.quote_id,
               li.room_id,
               li.catalog_id,
               li.catalog_square_footage_per_unit,
               li.category,
               li.description,
               li.base_sqft,
               li.waste_pct,
               li.quantity,
               li.unit,
               li.unit_price,
               li.line_total
            FROM line_items li
            WHERE li.quote_id IN (${placeholders})
            ORDER BY li.id;
         `;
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
         lineItemsByQuoteId.get(quoteId).push({
            id: row.id,
            room_id: row.room_id === null ? null : Number(row.room_id),
            catalog_id: row.catalog_id === null ? null : Number(row.catalog_id),
            catalog_square_footage_per_unit: row.catalog_square_footage_per_unit,
            category: row.category,
            description: row.description,
            base_sqft: row.base_sqft,
            waste_pct: row.waste_pct,
            quantity: row.quantity,
            unit: row.unit,
            unit_price: row.unit_price,
            line_total: row.line_total
         });
      }
      return lineItemsByQuoteId;
   }

   async getMaterialUsageForOrderIds(orderIds){
      if (orderIds.length === 0) {
         return new Map();
      }
      const placeholders = orderIds.map(() => '?').join(', ');
      const rows = await queryPool(
         `
            SELECT order_id, line_item_id, actual_installed_sqft, actual_material_sqft
            FROM order_material_usage
            WHERE order_id IN (${placeholders})
            ORDER BY line_item_id;
         `,
         orderIds
      );
      const materialUsageByOrderId = new Map();
      for (const row of rows) {
         const orderId = Number(row.order_id);
         if (!materialUsageByOrderId.has(orderId)) {
            materialUsageByOrderId.set(orderId, []);
         }
         materialUsageByOrderId.get(orderId).push({
            line_item_id: Number(row.line_item_id),
            actual_installed_sqft: row.actual_installed_sqft,
            actual_material_sqft: row.actual_material_sqft
         });
      }
      return materialUsageByOrderId;
   }

   async getOrders(clientId = null){
      const ownerCondition = clientId === null ? '' : ' AND r.client_id = ?';
      const values = clientId === null ? [] : [clientId];
      const rows = await new Promise((resolve, reject) => {
         const query = `
            SELECT
               o.id AS order_id,
               o.status,
               DATE_FORMAT(o.install_date, '%Y-%m-%d') AS install_date,
               DATE_FORMAT(o.actual_install_date, '%Y-%m-%d') AS actual_install_date,
               DATE_FORMAT(o.completion_date, '%Y-%m-%d') AS completion_date,
               o.completion_notes,
               r.id AS request_id,
               r.address,
               c.firstname AS first_name,
               c.lastname AS last_name,
               q.id AS quote_id,
               q.version_number,
               q.installation_date,
               q.estimated_material_cost,
               q.estimated_labor_cost,
               q.total_extra_costs,
               q.total_discounts,
               q.final_estimated_total
            FROM orders o
            JOIN client_responses cr ON cr.id = o.client_response_id
            JOIN quotes q ON q.id = cr.quote_id
            JOIN anna_request_responses ar ON ar.id = q.request_response_id
            JOIN requests r ON r.id = ar.request_id
            JOIN clients c ON c.id = r.client_id
            WHERE cr.response = 'accepted'${ownerCondition}
            ORDER BY o.id DESC;
         `;
         connection.query(query, values, (err, results) => {
            if(err) reject(new Error(err.message));
            else resolve(results);
         });
      });

      const [lineItemsByQuoteId, materialUsageByOrderId] = await Promise.all([
         this.getLineItemsForQuoteIds(rows.map(row => Number(row.quote_id))),
         this.getMaterialUsageForOrderIds(rows.map(row => Number(row.order_id)))
      ]);
      return rows.map(row => ({
         id: row.order_id,
         status: row.status,
         install_date: row.install_date,
         actual_install_date: row.actual_install_date,
         completion_date: row.completion_date,
         completion_notes: row.completion_notes,
         request_id: row.request_id,
         address: row.address,
         first_name: row.first_name,
         last_name: row.last_name,
         material_usage: materialUsageByOrderId.get(Number(row.order_id)) || [],
         quote: {
            id: row.quote_id,
            version_number: row.version_number,
            installation_date: row.installation_date,
            estimated_material_cost: row.estimated_material_cost,
            estimated_labor_cost: row.estimated_labor_cost,
            total_extra_costs: row.total_extra_costs,
            total_discounts: row.total_discounts,
            final_estimated_total: row.final_estimated_total,
            line_items: lineItemsByQuoteId.get(Number(row.quote_id)) || []
         }
      }));
   }

   async getBills(clientId = null){
      const ownerCondition = clientId === null ? '' : ' AND r.client_id = ?';
      const values = clientId === null ? [] : [clientId];
      const rows = await queryPool(
         `
            SELECT
               b.id,
               b.order_id,
               b.status,
               b.total,
               b.version_number,
               DATE_FORMAT(b.issued_at, '%Y-%m-%d %H:%i:%s') AS issued_at,
               DATE_FORMAT(b.due_date, '%Y-%m-%d') AS due_date,
               CASE
                  WHEN b.status IN ('issued', 'disputed')
                   AND DATE_ADD(b.issued_at, INTERVAL 7 DAY) <= NOW()
                  THEN 1
                  ELSE 0
               END AS is_overdue,
               r.address,
               c.id AS client_id,
               c.firstname AS first_name,
               c.lastname AS last_name,
               CASE
                  WHEN c.credit_card_number IS NULL OR c.credit_card_number = ''
                  THEN 0
                  ELSE 1
               END AS has_saved_card
            FROM bills b
            JOIN orders o ON o.id = b.order_id
            JOIN client_responses cr ON cr.id = o.client_response_id
            JOIN quotes q ON q.id = cr.quote_id
            JOIN anna_request_responses ar ON ar.id = q.request_response_id
            JOIN requests r ON r.id = ar.request_id
            JOIN clients c ON c.id = r.client_id
            WHERE cr.response = 'accepted'${ownerCondition}
            ORDER BY b.order_id DESC, b.version_number DESC;
         `,
         values
      );

      if (rows.length === 0) {
         return [];
      }

      const billIds = rows.map(row => Number(row.id));
      const placeholders = billIds.map(() => '?').join(', ');
      const [adjustments, responses, payments] = await Promise.all([
         queryPool(
            `
               SELECT
                  id,
                  bill_id,
                  description,
                  adjustment_type,
                  amount,
                  client_approved,
                  DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s') AS created_at
               FROM bill_adjustments
               WHERE bill_id IN (${placeholders})
               ORDER BY id;
            `,
            billIds
         ),
         queryPool(
            `
               SELECT
                  id,
                  bill_id,
                  actor,
                  response_type,
                  note,
                  parent_response_id,
                  DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s') AS created_at
               FROM bill_responses
               WHERE bill_id IN (${placeholders})
               ORDER BY id;
            `,
            billIds
         ),
         queryPool(
            `
               SELECT
                  id,
                  bill_id,
                  amount,
                  status,
                  payment_reference,
                  card_last_four,
                  DATE_FORMAT(paid_at, '%Y-%m-%d %H:%i:%s') AS paid_at
               FROM payments
               WHERE bill_id IN (${placeholders})
               ORDER BY id;
            `,
            billIds
         )
      ]);

      const byBillId = (items, mapper) => {
         const grouped = new Map();
         for (const item of items) {
            const billId = Number(item.bill_id);
            if (!grouped.has(billId)) grouped.set(billId, []);
            grouped.get(billId).push(mapper(item));
         }
         return grouped;
      };
      const adjustmentsByBill = byBillId(adjustments, row => ({
         id: row.id,
         description: row.description,
         adjustment_type: row.adjustment_type,
         amount: row.amount,
         client_approved: Boolean(row.client_approved),
         created_at: row.created_at
      }));
      const responsesByBill = byBillId(responses, row => ({
         id: row.id,
         actor: row.actor,
         response_type: row.response_type,
         note: row.note,
         parent_response_id: row.parent_response_id,
         created_at: row.created_at
      }));
      const paymentsByBill = byBillId(payments, row => ({
         id: row.id,
         amount: row.amount,
         status: row.status,
         payment_reference: row.payment_reference,
         card_last_four: row.card_last_four,
         paid_at: row.paid_at
      }));

      return rows.map(row => ({
         id: row.id,
         order_id: row.order_id,
         status: row.status,
         total: row.total,
         version_number: row.version_number,
         issued_at: row.issued_at,
         due_date: row.due_date,
         is_overdue: Boolean(row.is_overdue),
         address: row.address,
         client_id: row.client_id,
         first_name: row.first_name,
         last_name: row.last_name,
         has_saved_card: Boolean(row.has_saved_card),
         adjustments: adjustmentsByBill.get(Number(row.id)) || [],
         responses: responsesByBill.get(Number(row.id)) || [],
         payments: paymentsByBill.get(Number(row.id)) || []
      }));
   }

   async getBill(billId, clientId = null){
      const bills = await this.getBills(clientId);
      return bills.find(bill => bill.id === billId) || null;
   }

   async createBill(orderId, adjustment = null){
      return withTransaction(async query => {
         const orderRows = await query(
            `
               SELECT
                  o.id,
                  o.status,
                  q.id AS quote_id,
                  q.version_number,
                  q.final_estimated_total
               FROM orders o
               JOIN client_responses cr ON cr.id = o.client_response_id
               JOIN quotes q ON q.id = cr.quote_id
               WHERE o.id = ?
                 AND cr.response = 'accepted'
               FOR UPDATE;
            `,
            [orderId]
         );
         if (orderRows.length === 0) return null;
         if (orderRows[0].status !== 'completed') return {conflict: 'order_not_completed'};

         const existingBills = await query("SELECT id FROM bills WHERE order_id = ? LIMIT 1;", [orderId]);
         if (existingBills.length > 0) return {conflict: 'bill_already_exists'};

         const order = orderRows[0];
         const baseTotalCents = Math.round(Number(order.final_estimated_total) * 100);
         const adjustmentCents = adjustment === null
            ? 0
            : Math.round(Number(adjustment.amount) * 100)
               * (adjustment.adjustment_type === 'charge' ? 1 : -1);
         const totalCents = baseTotalCents + adjustmentCents;
         if (!Number.isSafeInteger(totalCents) || totalCents < 0 || totalCents > 9999999999) {
            return {conflict: 'invalid_adjustment_total'};
         }

         const billResult = await query(
            `
               INSERT INTO bills (
                  order_id,
                  status,
                  total,
                  version_number,
                  issued_at,
                  due_date
               )
               VALUES (?, 'issued', ?, 1, NOW(), CURDATE());
            `,
            [orderId, (totalCents / 100).toFixed(2)]
         );
         await query(
            `
               INSERT INTO bill_adjustments (
                  bill_id,
                  description,
                  adjustment_type,
                  amount,
                  client_approved
               )
               VALUES (?, ?, 'base', ?, TRUE);
            `,
            [billResult.insertId, `Accepted quote v${order.version_number}`, (baseTotalCents / 100).toFixed(2)]
         );
         if (adjustment !== null) {
            await query(
               `
                  INSERT INTO bill_adjustments (
                     bill_id,
                     description,
                     adjustment_type,
                     amount,
                     client_approved
                  )
                  VALUES (?, ?, ?, ?, ?);
               `,
               [
                  billResult.insertId,
                  adjustment.description,
                  adjustment.adjustment_type,
                  (adjustmentCents / 100).toFixed(2),
                  adjustment.client_approved
               ]
            );
         }
         return {id: billResult.insertId, order_id: orderId, status: 'issued', total: (totalCents / 100).toFixed(2), version_number: 1};
      });
   }

   async disputeBill(billId, clientId, note){
      return withTransaction(async query => {
         const billRows = await query(
            `
               SELECT b.id, b.status
               FROM bills b
               JOIN orders o ON o.id = b.order_id
               JOIN client_responses cr ON cr.id = o.client_response_id
               JOIN quotes q ON q.id = cr.quote_id
               JOIN anna_request_responses ar ON ar.id = q.request_response_id
               JOIN requests r ON r.id = ar.request_id
               WHERE b.id = ?
                 AND r.client_id = ?
                 AND cr.response = 'accepted'
               FOR UPDATE;
            `,
            [billId, clientId]
         );
         if (billRows.length === 0) return null;
         if (billRows[0].status !== 'issued') return {conflict: 'bill_not_disputable'};

         const responseResult = await query(
            "INSERT INTO bill_responses (bill_id, actor, response_type, note) VALUES (?, 'client', 'dispute', ?);",
            [billId, note]
         );
         await query(
            "INSERT INTO disputes (bill_id, client_response_id, status) VALUES (?, ?, 'open');",
            [billId, responseResult.insertId]
         );
         await query("UPDATE bills SET status = 'disputed' WHERE id = ?;", [billId]);
         return {id: billId, status: 'disputed'};
      });
   }

   async respondToBill(billId, responseType, note, adjustment = null){
      return withTransaction(async query => {
         const billRows = await query(
            "SELECT id, order_id, status, total FROM bills WHERE id = ? FOR UPDATE;",
            [billId]
         );
         if (billRows.length === 0) return null;
         const bill = billRows[0];
         if (bill.status !== 'issued' && bill.status !== 'disputed') return {conflict: 'bill_not_editable'};

         const disputes = await query(
            `
               SELECT id, client_response_id
               FROM disputes
               WHERE bill_id = ?
                 AND status = 'open'
               ORDER BY id DESC
               LIMIT 1
               FOR UPDATE;
            `,
            [billId]
         );
         const parentResponseId = disputes.length > 0 ? disputes[0].client_response_id : null;
         let newTotalCents = null;
         let adjustmentCents = null;
         if (responseType !== 'explanation') {
            const oldTotalCents = Math.round(Number(bill.total) * 100);
            const requestedAdjustmentCents = Math.round(Number(adjustment.amount) * 100);
            adjustmentCents = responseType === 'charge'
               ? requestedAdjustmentCents
               : -requestedAdjustmentCents;
            newTotalCents = oldTotalCents + adjustmentCents;
            if (!Number.isSafeInteger(newTotalCents) || newTotalCents < 0 || newTotalCents > 9999999999) {
               return {conflict: 'invalid_adjustment_total'};
            }
         }

         await query(
            `
               INSERT INTO bill_responses (
                  bill_id,
                  actor,
                  response_type,
                  note,
                  parent_response_id
               )
               VALUES (?, 'anna', ?, ?, ?);
            `,
            [billId, responseType, note, parentResponseId]
         );

         if (disputes.length > 0) {
            await query(
               `
                  UPDATE disputes
                  SET status = 'responded',
                      responded_at = NOW()
                  WHERE id = ?;
               `,
               [disputes[0].id]
            );
         }

         if (responseType === 'explanation') {
            if (bill.status === 'disputed') {
               await query("UPDATE bills SET status = 'issued' WHERE id = ?;", [billId]);
            }
            return {id: billId, status: bill.status === 'disputed' ? 'issued' : bill.status};
         }

         const versionRows = await query(
            "SELECT MAX(version_number) AS latest_version FROM bills WHERE order_id = ?;",
            [bill.order_id]
         );
         const nextVersion = Number(versionRows[0].latest_version) + 1;
         const revisedBill = await query(
            `
               INSERT INTO bills (
                  order_id,
                  status,
                  total,
                  version_number,
                  issued_at,
                  due_date
               )
               VALUES (?, 'issued', ?, ?, NOW(), CURDATE());
            `,
            [bill.order_id, (newTotalCents / 100).toFixed(2), nextVersion]
         );
         await query(
            `
               INSERT INTO bill_adjustments (
                  bill_id,
                  description,
                  adjustment_type,
                  amount,
                  client_approved
               )
               SELECT
                  ?,
                  description,
                  adjustment_type,
                  amount,
                  client_approved
               FROM bill_adjustments
               WHERE bill_id = ?;
            `,
            [revisedBill.insertId, billId]
         );
         await query(
            `
               INSERT INTO bill_adjustments (
                  bill_id,
                  description,
                  adjustment_type,
                  amount,
                  client_approved
               )
               VALUES (?, ?, ?, ?, ?);
            `,
            [revisedBill.insertId, adjustment.description, responseType, (adjustmentCents / 100).toFixed(2), Boolean(adjustment.client_approved)]
         );
         await query("UPDATE bills SET status = 'superseded' WHERE id = ?;", [billId]);
         return {
            id: revisedBill.insertId,
            order_id: bill.order_id,
            status: 'issued',
            total: (newTotalCents / 100).toFixed(2),
            version_number: nextVersion
         };
      });
   }

   async payBill(billId, clientId){
      return withTransaction(async query => {
         const billRows = await query(
            `
               SELECT
                  b.id,
                  b.total,
                  b.status,
                  c.credit_card_number
               FROM bills b
               JOIN orders o ON o.id = b.order_id
               JOIN client_responses cr ON cr.id = o.client_response_id
               JOIN quotes q ON q.id = cr.quote_id
               JOIN anna_request_responses ar ON ar.id = q.request_response_id
               JOIN requests r ON r.id = ar.request_id
               JOIN clients c ON c.id = r.client_id
               WHERE b.id = ?
                 AND c.id = ?
                 AND cr.response = 'accepted'
               FOR UPDATE;
            `,
            [billId, clientId]
         );
         if (billRows.length === 0) return null;
         const bill = billRows[0];
         if (bill.status !== 'issued' && bill.status !== 'disputed') {
            return {conflict: 'bill_not_payable'};
         }

         const cardNumber = typeof bill.credit_card_number === 'string' ? bill.credit_card_number : '';
         const normalizedCardNumber = cardNumber.replace(/\D/g, '');
         const totalCents = Math.round(Number(bill.total) * 100);
         if (totalCents > 0 && normalizedCardNumber.length < 4) return {conflict: 'saved_card_missing'};

         const paymentReference = `DEMO-${crypto.randomBytes(12).toString('hex').toUpperCase()}`;
         const paymentResult = await query(
            `
               INSERT INTO payments (
                  bill_id,
                  client_id,
                  amount,
                  status,
                  payment_reference,
                  card_last_four,
                  paid_at
               )
               VALUES (?, ?, ?, 'succeeded', ?, ?, NOW());
            `,
            [billId, clientId, (totalCents / 100).toFixed(2), paymentReference, normalizedCardNumber.slice(-4) || null]
         );
         await query("UPDATE bills SET status = 'paid' WHERE id = ?;", [billId]);
         await query(
            `
               UPDATE disputes
               SET status = 'resolved',
                   resolved_at = NOW()
               WHERE bill_id = ?
                 AND status IN ('open', 'responded');
            `,
            [billId]
         );
         return {
            id: paymentResult.insertId,
            bill_id: billId,
            amount: (totalCents / 100).toFixed(2),
            status: 'succeeded',
            payment_reference: paymentReference
         };
      });
   }

   async updateOrderStatus(orderId, nextStatus, installationDetails = null){
      return withTransaction(async query => {
         const orderRows = await query(
            `
               SELECT o.status, q.id AS quote_id
               FROM orders o
               JOIN client_responses cr ON cr.id = o.client_response_id
               JOIN quotes q ON q.id = cr.quote_id
               WHERE o.id = ?
               FOR UPDATE;
            `,
            [orderId]
         );
         if (orderRows.length === 0) {
            return null;
         }

         const currentStatus = orderRows[0].status;
         const allowedTransitions = Object.prototype.hasOwnProperty.call(ORDER_STATUS_TRANSITIONS, currentStatus)
            ? ORDER_STATUS_TRANSITIONS[currentStatus]
            : [];
         if (currentStatus !== nextStatus && !allowedTransitions.includes(nextStatus)) {
            return {conflict: 'invalid_transition', current_status: currentStatus};
         }

         const materialRows = await query(
            "SELECT id FROM line_items WHERE quote_id = ? AND category = 'material' ORDER BY id;",
            [orderRows[0].quote_id]
         );
         const materialLineItemIds = materialRows.map(row => Number(row.id));

         if (installationDetails) {
            const suppliedIds = installationDetails.material_usage
               .map(item => item.line_item_id)
               .sort((left, right) => left - right);
            const expectedIds = [...materialLineItemIds].sort((left, right) => left - right);
            if (
               suppliedIds.length !== expectedIds.length
               || suppliedIds.some((id, index) => id !== expectedIds[index])
            ) {
               return {conflict: 'invalid_material_usage'};
            }

            await query(
               `
                  UPDATE orders
                  SET actual_install_date = ?,
                      completion_date = ?,
                      completion_notes = ?
                  WHERE id = ?;
               `,
               [
                  installationDetails.actual_install_date,
                  installationDetails.completion_date,
                  installationDetails.completion_notes,
                  orderId
               ]
            );
            for (const item of installationDetails.material_usage) {
               await query(
                  `
                     INSERT INTO order_material_usage (
                        order_id,
                        line_item_id,
                        actual_installed_sqft,
                        actual_material_sqft
                     )
                     VALUES (?, ?, ?, ?)
                     ON DUPLICATE KEY UPDATE
                        actual_installed_sqft = VALUES(actual_installed_sqft),
                        actual_material_sqft = VALUES(actual_material_sqft);
                  `,
                  [
                     orderId,
                     item.line_item_id,
                     item.actual_installed_sqft,
                     item.actual_material_sqft
                  ]
               );
            }
         }

         if (nextStatus === 'completed') {
            const usageRows = await query(
               `
                  SELECT COUNT(*) AS material_count,
                         SUM(
                            omu.actual_installed_sqft IS NULL
                            OR omu.actual_material_sqft IS NULL
                         ) AS missing_count
                  FROM line_items li
                  LEFT JOIN order_material_usage omu
                     ON omu.order_id = ? AND omu.line_item_id = li.id
                  WHERE li.quote_id = ? AND li.category = 'material';
               `,
               [orderId, orderRows[0].quote_id]
            );
            if (Number(usageRows[0].material_count) > 0 && Number(usageRows[0].missing_count) > 0) {
               return {conflict: 'missing_material_usage'};
            }
         }

         await query("UPDATE orders SET status = ? WHERE id = ?;", [nextStatus, orderId]);
         return {id: orderId, status: nextStatus};
      });
   }

  async hashPassword(plainTextPassword) {
      // 10 to 12 salt rounds is optimal for modern security/performance balance
      const saltRounds = 10; 
   
      // Generates salt and hashes the password automatically
      const hashedPassword = await bcrypt.hash(plainTextPassword, saltRounds);
      return hashedPassword;
  }

  async registerUser(email, password, firstname, lastname, credit_card_number, phone_number, address){
      const hashedPassword = await this.hashPassword(password);
      const result = await new Promise((resolve, reject) => {
         const query = `
            INSERT INTO clients (
               email,
               password,
               firstname,
               lastname,
               credit_card_number,
               phone_number,
               address,
               signintime
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, NULL);
         `;
         connection.query(query, [email, hashedPassword, firstname, lastname, credit_card_number, phone_number, address], (err, insertResult) => {
            if(err) reject(new Error(err.message));
            else resolve(insertResult);
         });
      });
      return {id: result.insertId};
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
      return withTransaction(async query => {
         const requestResult = await query(
            "INSERT INTO requests (client_id, budget, notes, address, installation_date) VALUES (?, ?, ?, ?, ?);",
            [client_id, budget, notes, address, installation_date]
         );
         const requestId = requestResult.insertId;

         for (const room of rooms) {
            await query(
               `
                  INSERT INTO rooms (
                     request_id,
                     room_type,
                     square_footage,
                     catalog_id,
                     material_current,
                     preference_design,
                     removal_required
                  )
                  VALUES (?, ?, ?, ?, ?, ?, ?);
               `,
               [requestId, room.room_type, room.square_footage, room.catalog_id, room.material_current, room.preference_design, room.removal_required]
            );
         }

         for (let i = 0; i < photos.length; i++) {
            await query(
               "INSERT INTO photos (request_id, photo, photo_number) VALUES (?, ?, ?);",
               [requestId, photos[i], i + 1]
            );
         }

         return requestId;
      });
   }

   async getCatalog(includeInactive = false){
      const activeFilter = includeInactive ? '' : 'AND c.is_active = TRUE';
      return queryPool(
         `
            SELECT
               c.id,
               c.product_name,
               f.type_name,
               m.name,
               c.color,
               p.unit_type,
               c.unit_price,
               c.product_width_dimension_inches,
               c.product_length_dimension_inches,
               c.square_footage_per_unit,
               c.description,
               c.is_active
            FROM catalog c
            LEFT JOIN pricing_units p ON c.pricing_unit_id = p.id
            LEFT JOIN floor_types f ON c.floor_type_id = f.id
            LEFT JOIN manufacturers m ON c.manufacturer_id = m.id
            WHERE 1 = 1 ${activeFilter}
            ORDER BY c.id;
         `
      );
   }

   async getCatalogOptions(){
      const [floorTypes, manufacturers, pricingUnits] = await Promise.all([
         queryPool('SELECT id, type_name AS label FROM floor_types ORDER BY type_name;'),
         queryPool(
            `
               SELECT m.id, m.name AS label, COUNT(c.id) AS catalog_count
               FROM manufacturers m
               LEFT JOIN catalog c ON c.manufacturer_id = m.id
               GROUP BY m.id, m.name
               ORDER BY m.name;
            `
         ),
         queryPool('SELECT id, unit_type AS label FROM pricing_units ORDER BY unit_type;')
      ]);
      return {floorTypes, manufacturers, pricingUnits};
   }

   async getPricingUnitTypes(){
      return queryPool(
         'SELECT unit_type FROM pricing_units WHERE unit_type IS NOT NULL ORDER BY unit_type;'
      );
   }

   async getRequestRoomProducts(requestId){
      return queryPool(
         `
            SELECT
               r.id AS room_id,
               c.id AS product_id,
               p.unit_type,
               c.square_footage_per_unit
            FROM rooms r
            LEFT JOIN catalog c ON r.catalog_id = c.id
            LEFT JOIN pricing_units p ON c.pricing_unit_id = p.id
            WHERE r.request_id = ?;
         `,
         [requestId]
      );
   }

   async createManufacturer(name){
      return queryPool('INSERT INTO manufacturers (name) VALUES (?);', [name]);
   }

   async updateManufacturer(id, name){
      await queryPool('UPDATE manufacturers SET name = ? WHERE id = ?;', [name, id]);
      const rows = await queryPool('SELECT id FROM manufacturers WHERE id = ?;', [id]);
      return rows.length > 0;
   }

   async deleteManufacturer(id){
      return withTransaction(async query => {
         const manufacturers = await query(
            'SELECT id FROM manufacturers WHERE id = ? FOR UPDATE;',
            [id]
         );
         if (manufacturers.length === 0) {
            return {notFound: true};
         }

         const products = await query(
            'SELECT id FROM catalog WHERE manufacturer_id = ? LIMIT 1;',
            [id]
         );
         if (products.length > 0) {
            return {inUse: true};
         }

         await query('DELETE FROM manufacturers WHERE id = ?;', [id]);
         return {deleted: true};
      });
   }

   async createCatalogProduct(product){
      return queryPool(
         `
            INSERT INTO catalog (
               product_name,
               floor_type_id,
               manufacturer_id,
               color,
               pricing_unit_id,
               unit_price,
               product_width_dimension_inches,
               product_length_dimension_inches,
               square_footage_per_unit,
               description
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
         `,
         [
            product.product_name,
            product.floor_type_id,
            product.manufacturer_id,
            product.color,
            product.pricing_unit_id,
            product.unit_price,
            product.product_width_dimension_inches,
            product.product_length_dimension_inches,
            product.square_footage_per_unit,
            product.description
         ]
      );
   }

   async updateCatalogProduct(id, product){
      await queryPool(
         `
            UPDATE catalog
            SET product_name = ?, description = ?, color = ?, unit_price = ?,
                product_width_dimension_inches = ?, product_length_dimension_inches = ?,
                square_footage_per_unit = ?
            WHERE id = ?;
         `,
         [
            product.product_name,
            product.description,
            product.color,
            product.unit_price,
            product.product_width_dimension_inches,
            product.product_length_dimension_inches,
            product.square_footage_per_unit,
            id
         ]
      );
      const rows = await queryPool('SELECT id FROM catalog WHERE id = ?;', [id]);
      return rows.length > 0;
   }

   async setCatalogProductActive(id, isActive){
      await queryPool('UPDATE catalog SET is_active = ? WHERE id = ?;', [isActive, id]);
      const rows = await queryPool('SELECT id FROM catalog WHERE id = ?;', [id]);
      return rows.length > 0;
   }

   async getRequests(){
      const rows = await new Promise((resolve, reject) => {
         const query = `
            SELECT
               r.id,
               c.firstname AS first_name,
               c.lastname AS last_name,
               r.budget,
               r.notes,
               r.address,
               r.installation_date,
               CASE
                  WHEN ar.response = 'rejected' THEN 'rejected'
                  WHEN q.id IS NULL THEN 'pending'
                  WHEN cr.response IS NULL THEN 'awaiting_client'
                  WHEN cr.response = 'countered' THEN 'awaiting_anna'
                  WHEN cr.response = 'accepted' THEN 'accepted'
                  WHEN cr.response = 'declined' THEN 'declined'
                  ELSE 'pending'
               END AS status
            FROM requests r
            JOIN clients c ON r.client_id = c.id
            LEFT JOIN (
               SELECT request_id, MAX(id) AS response_id
               FROM anna_request_responses
               GROUP BY request_id
            ) latest_response ON latest_response.request_id = r.id
            LEFT JOIN anna_request_responses ar ON ar.id = latest_response.response_id
            LEFT JOIN quotes q ON q.request_response_id = ar.id
            LEFT JOIN client_responses cr ON cr.quote_id = q.id
            ORDER BY r.installation_date ASC, r.id DESC;
         `;
         connection.query(query, (err, results) => {
            if(err) reject(new Error(err.message));
            else resolve(results);
         });
      });
      return rows;
   }

   async getClientRequests(clientId){
      const rows = await new Promise((resolve, reject) => {
         const query = `
            SELECT
               r.id,
               r.budget,
               r.address,
               DATE_FORMAT(r.installation_date, '%Y-%m-%d') AS installation_date,
               CASE
                  WHEN ar.response = 'rejected' THEN 'rejected'
                  WHEN q.id IS NULL THEN 'pending'
                  WHEN cr.response IS NULL THEN 'awaiting_client'
                  WHEN cr.response = 'countered' THEN 'awaiting_anna'
                  WHEN cr.response = 'accepted' THEN 'accepted'
                  WHEN cr.response = 'declined' THEN 'declined'
                  ELSE 'pending'
               END AS status,
               rr.reason AS rejection_reason,
               q.id AS quote_id,
               q.version_number,
               DATE_FORMAT(q.installation_date, '%Y-%m-%d') AS quote_installation_date,
               q.estimated_material_cost,
               q.estimated_labor_cost,
               q.total_extra_costs,
               q.total_discounts,
               q.final_estimated_total
            FROM requests r
            LEFT JOIN (
               SELECT request_id, MAX(id) AS response_id
               FROM anna_request_responses
               GROUP BY request_id
            ) latest_response ON latest_response.request_id = r.id
            LEFT JOIN anna_request_responses ar ON ar.id = latest_response.response_id
            LEFT JOIN anna_request_rejection_responses rr ON rr.request_response_id = ar.id
            LEFT JOIN quotes q ON q.request_response_id = ar.id
            LEFT JOIN client_responses cr ON cr.quote_id = q.id
            WHERE r.client_id = ?
            ORDER BY r.installation_date ASC, r.id DESC;
         `;
         connection.query(query, [clientId], (err, results) => {
            if(err) reject(new Error(err.message));
            else resolve(results);
         });
      });

      const quoteIds = rows.filter(row => row.quote_id !== null).map(row => Number(row.quote_id));
      const lineItemsByQuoteId = await this.getLineItemsForQuoteIds(quoteIds);
      return rows.map(row => {
         const {quote_id, version_number, quote_installation_date, estimated_material_cost, estimated_labor_cost, total_extra_costs, total_discounts, final_estimated_total, rejection_reason, ...request} = row;
         return {
            ...request,
            rejection: rejection_reason === null ? null : {reason: rejection_reason},
            quote: quote_id === null ? null : {
               id: quote_id,
               version_number,
               installation_date: quote_installation_date,
               estimated_material_cost,
               estimated_labor_cost,
               total_extra_costs,
               total_discounts,
               final_estimated_total,
               line_items: lineItemsByQuoteId.get(Number(quote_id)) || []
            }
         };
      });
   }

   async getRequestDetails(requestId, clientId = null){
      const requestRows = await new Promise((resolve, reject) => {
         const ownerCondition = clientId === null ? '' : ' AND r.client_id = ?';
         const query = `
            SELECT
               r.id,
               c.firstname AS first_name,
               c.lastname AS last_name,
               r.budget,
               r.notes,
               r.address,
               DATE_FORMAT(r.installation_date, '%Y-%m-%d') AS installation_date
            FROM requests r
            JOIN clients c ON r.client_id = c.id
            WHERE r.id = ?${ownerCondition}
            LIMIT 1;
         `;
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
         const query = `
            SELECT
               r.id,
               r.room_type,
               r.square_footage,
               r.material_current,
               r.preference_design,
               r.removal_required,
               c.id AS product_id,
               c.product_name,
               f.type_name,
               m.name AS manufacturer_name,
               c.color,
               p.unit_type,
               c.unit_price,
               c.product_width_dimension_inches,
               c.product_length_dimension_inches,
               c.square_footage_per_unit,
               c.description
            FROM rooms r
            LEFT JOIN catalog c ON r.catalog_id = c.id
            LEFT JOIN floor_types f ON c.floor_type_id = f.id
            LEFT JOIN manufacturers m ON c.manufacturer_id = m.id
            LEFT JOIN pricing_units p ON c.pricing_unit_id = p.id
            WHERE r.request_id = ?
            ORDER BY r.id;
         `;
         connection.query(query, [requestId], (err, results) => {
            if(err) reject(new Error(err.message));
            else resolve(results);
         });
      });

      const photoRows = await queryPool(
         "SELECT photo_number, photo FROM photos WHERE request_id = ? ORDER BY photo_number;",
         [requestId]
      );
      const photos = photoRows.map(row => {
         const photo = Buffer.isBuffer(row.photo) ? row.photo : Buffer.from(row.photo || '');
         const mimeType = getPhotoMimeType(photo);
         return {
            photo_number: Number(row.photo_number),
            mime_type: mimeType,
            data_url: mimeType ? `data:${mimeType};base64,${photo.toString('base64')}` : null
         };
      });

      const rejectionRows = await new Promise((resolve, reject) => {
         const query = `
            SELECT
               rr.reason,
               DATE_FORMAT(ar.date, '%Y-%m-%d %H:%i:%s') AS rejected_at
            FROM anna_request_responses ar
            JOIN anna_request_rejection_responses rr
              ON rr.request_response_id = ar.id
            WHERE ar.request_id = ?
              AND ar.response = 'rejected'
            ORDER BY ar.id DESC
            LIMIT 1;
         `;
         connection.query(query, [requestId], (err, results) => {
            if(err) reject(new Error(err.message));
            else resolve(results);
         });
      });

      const quoteRows = await new Promise((resolve, reject) => {
         const query = `
            SELECT
               q.id,
               q.version_number,
               DATE_FORMAT(q.installation_date, '%Y-%m-%d') AS quote_installation_date,
               q.estimated_material_cost,
               q.estimated_labor_cost,
               q.total_extra_costs,
               q.total_discounts,
               q.final_estimated_total,
               DATE_FORMAT(ar.date, '%Y-%m-%d %H:%i:%s') AS created_at,
               cr.response AS client_response,
               DATE_FORMAT(cr.date, '%Y-%m-%d %H:%i:%s') AS client_response_date,
               cp.id AS counter_proposal_id,
               cp.note AS counter_note,
               cp.suggested_price AS counter_suggested_price
            FROM quotes q
            JOIN anna_request_responses ar ON q.request_response_id = ar.id
            LEFT JOIN client_responses cr ON cr.quote_id = q.id
            LEFT JOIN counter_proposals cp ON cp.client_response_id = cr.id
            WHERE ar.request_id = ?
              AND ar.response = 'quoted'
            ORDER BY q.version_number, q.id;
         `;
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
         installation_date: row.quote_installation_date,
         estimated_material_cost: row.estimated_material_cost,
         estimated_labor_cost: row.estimated_labor_cost,
         total_extra_costs: row.total_extra_costs,
         total_discounts: row.total_discounts,
         final_estimated_total: row.final_estimated_total,
         line_items: lineItemsByQuoteId.get(Number(row.id)) || [],
         created_at: row.created_at,
         client_response: row.client_response === null ? null : {
            response: row.client_response,
            date: row.client_response_date
         },
         counter_proposal: row.counter_proposal_id === null ? null : {
            id: row.counter_proposal_id,
            note: row.counter_note,
            suggested_price: row.counter_suggested_price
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
         installation_date: currentQuote.installation_date,
         estimated_material_cost: currentQuote.estimated_material_cost,
         estimated_labor_cost: currentQuote.estimated_labor_cost,
         total_extra_costs: currentQuote.total_extra_costs,
         total_discounts: currentQuote.total_discounts,
         final_estimated_total: currentQuote.final_estimated_total,
         line_items: currentQuote.line_items
      } : null;
      return {
         request: requestRows[0],
         status,
         photos,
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

   async createQuote(requestId, installationDate, expectedVersion, totals, lineItems = []){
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

         const existingRejection = await query(
            `
               SELECT id
               FROM anna_request_responses
               WHERE request_id = ?
                 AND response = 'rejected'
               LIMIT 1;
            `,
            [requestId]
         );
         if (existingRejection.length > 0) {
            await rollback();
            return {conflict: 'already_rejected'};
         }

         const currentQuoteRows = await query(
            `
               SELECT
                  q.id,
                  q.version_number,
                  cr.response AS client_response,
                  cp.id AS counter_proposal_id
               FROM quotes q
               JOIN anna_request_responses ar ON q.request_response_id = ar.id
               LEFT JOIN client_responses cr ON cr.quote_id = q.id
               LEFT JOIN counter_proposals cp ON cp.client_response_id = cr.id
               WHERE ar.request_id = ?
               ORDER BY q.version_number DESC, q.id DESC
               LIMIT 1;
            `,
            [requestId]
         );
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

            const existingAnswer = await query(
               `
                  SELECT id
                  FROM anna_request_responses
                  WHERE counter_proposal_id = ?
                  LIMIT 1;
               `,
               [currentQuote.counter_proposal_id]
            );
            if (existingAnswer.length > 0) {
               await rollback();
               return {conflict: 'counter_already_answered'};
            }
            counterProposalId = currentQuote.counter_proposal_id;
         } else {
            const existingResponses = await query(
               `
                  SELECT id
                  FROM anna_request_responses
                  WHERE request_id = ?
                  LIMIT 1;
               `,
               [requestId]
            );
            if (existingResponses.length > 0) {
               await rollback();
               return {conflict: 'invalid_quote_state'};
            }
         }

         const roomRows = await query(
            `
               SELECT r.id, r.catalog_id, c.square_footage_per_unit
               FROM rooms r
               LEFT JOIN catalog c ON c.id = r.catalog_id
               WHERE r.request_id = ?;
            `,
            [requestId]
         );
         const requestRoomIds = new Set(roomRows.map(row => Number(row.id)));
         const catalogIdByRoomId = new Map(
            roomRows.map(row => [Number(row.id), row.catalog_id === null ? null : Number(row.catalog_id)])
         );
         const coverageByRoomId = new Map(
            roomRows.map(row => [
               Number(row.id),
               row.square_footage_per_unit === null ? null : Number(row.square_footage_per_unit)
            ])
         );
         if (lineItems.some(item => item.room_id !== null && !requestRoomIds.has(item.room_id))) {
            await rollback();
            return {conflict: 'invalid_line_item_room'};
         }
         if (lineItems.some(item =>
            item.category === 'material'
            && (
               item.room_id === null
               || catalogIdByRoomId.get(item.room_id) == null
               || coverageByRoomId.get(item.room_id) == null
            )
         )) {
            await rollback();
            return {conflict: 'invalid_line_item_catalog'};
         }

         const responseResult = await query(
            `
               INSERT INTO anna_request_responses (
                  request_id,
                  date,
                  response,
                  counter_proposal_id
               )
               VALUES (?, NOW(), 'quoted', ?);
            `,
            [requestId, counterProposalId]
         );
         const nextVersion = currentVersion + 1;
         const quoteResult = await query(
            `
               INSERT INTO quotes (
                  request_response_id,
                  installation_date,
                  estimated_material_cost,
                  estimated_labor_cost,
                  total_extra_costs,
                  total_discounts,
                  final_estimated_total,
                  version_number
               )
               VALUES (?, ?, ?, ?, ?, ?, ?, ?);
            `,
            [
               responseResult.insertId,
               installationDate,
               totals.estimated_material_cost,
               totals.estimated_labor_cost,
               totals.total_extra_costs,
               totals.total_discounts,
               totals.final_estimated_total,
               nextVersion
            ]
         );
         const insertedLineItems = [];
         for (const item of lineItems) {
            const catalogId = item.category === 'material' && item.room_id !== null
               ? catalogIdByRoomId.get(item.room_id) ?? null
               : null;
            const catalogSquareFootagePerUnit = item.category === 'material' && item.room_id !== null
               ? coverageByRoomId.get(item.room_id) ?? null
               : null;
            const lineItemResult = await query(
               `
                  INSERT INTO line_items (
                     quote_id,
                     room_id,
                     catalog_id,
                     catalog_square_footage_per_unit,
                     category,
                     description,
                     base_sqft,
                     waste_pct,
                     quantity,
                     unit,
                     unit_price,
                     line_total
                  )
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
               `,
               [
                  quoteResult.insertId,
                  item.room_id,
                  catalogId,
                  catalogSquareFootagePerUnit,
                  item.category,
                  item.description,
                  item.base_sqft,
                  item.waste_pct,
                  item.quantity,
                  item.unit,
                  item.unit_price,
                  item.line_total
               ]
            );
            insertedLineItems.push({
               id: lineItemResult.insertId,
               ...item,
               catalog_id: catalogId,
               catalog_square_footage_per_unit: catalogSquareFootagePerUnit
            });
         }

         await new Promise((resolve, reject) => {
            dbConnection.commit(err => {
               if(err) reject(new Error(err.message));
               else resolve();
            });
         });
         transactionStarted = false;

         return {
            id: quoteResult.insertId,
            version_number: nextVersion,
            installation_date: installationDate,
            ...totals,
            line_items: insertedLineItems
         };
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

         const requestRows = await query(
            `
               SELECT id
               FROM requests
               WHERE id = ?
                 AND client_id = ?
               FOR UPDATE;
            `,
            [requestId, clientId]
         );
         if (requestRows.length === 0) {
            await rollback();
            return null;
         }

         const currentQuoteRows = await query(
            `
               SELECT
                  q.id,
                  DATE_FORMAT(q.installation_date, '%Y-%m-%d') AS installation_date
               FROM quotes q
               JOIN anna_request_responses ar ON q.request_response_id = ar.id
               WHERE ar.request_id = ?
                 AND ar.response = 'quoted'
               ORDER BY q.version_number DESC, q.id DESC
               LIMIT 1;
            `,
            [requestId]
         );
         if (currentQuoteRows.length === 0 || Number(currentQuoteRows[0].id) !== quoteId) {
            await rollback();
            return {conflict: 'stale_quote'};
         }

         const existingResponse = await query("SELECT id FROM client_responses WHERE quote_id = ? LIMIT 1;", [quoteId]);
         if (existingResponse.length > 0) {
            await rollback();
            return {conflict: 'already_responded'};
         }

         const responseResult = await query(
            `
               INSERT INTO client_responses (quote_id, response, date)
               VALUES (?, ?, NOW());
            `,
            [quoteId, response]
         );
         let counterProposalId = null;
         let orderId = null;

         if (response === 'countered') {
            const proposalResult = await query(
               `
                  INSERT INTO counter_proposals (
                     client_response_id,
                     note,
                     suggested_price,
                     date
                  )
                  VALUES (?, ?, ?, NOW());
               `,
               [
                  responseResult.insertId,
                  counterProposal.note,
                  counterProposal.suggested_price
               ]
            );
            counterProposalId = proposalResult.insertId;
         } else if (response === 'accepted') {
            const orderResult = await query(
               "INSERT INTO orders (client_response_id, install_date) VALUES (?, ?);",
               [
                  responseResult.insertId,
                  currentQuoteRows[0].installation_date ? `${currentQuoteRows[0].installation_date} 00:00:00` : null
               ]
            );
            orderId = orderResult.insertId;
            await query(
               `
                  INSERT INTO order_material_usage (
                     order_id,
                     line_item_id,
                     actual_installed_sqft,
                     actual_material_sqft
                  )
                  SELECT ?, id, NULL, NULL
                  FROM line_items
                  WHERE quote_id = ? AND category = 'material';
               `,
               [orderId, quoteId]
            );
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

         const existingRejection = await query(
            `
               SELECT ar.id
               FROM anna_request_responses ar
               JOIN anna_request_rejection_responses rr
                 ON rr.request_response_id = ar.id
               WHERE ar.request_id = ?
                 AND ar.response = 'rejected'
               LIMIT 1;
            `,
            [requestId]
         );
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

         const existingQuote = await query(
            `
               SELECT q.id
               FROM quotes q
               JOIN anna_request_responses ar ON q.request_response_id = ar.id
               WHERE ar.request_id = ?
               LIMIT 1;
            `,
            [requestId]
         );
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

         const responseResult = await query(
            `
               INSERT INTO anna_request_responses (request_id, date, response)
               VALUES (?, NOW(), 'rejected');
            `,
            [requestId]
         );
         await query(
            `
               INSERT INTO anna_request_rejection_responses (
                  request_response_id,
                  reason
               )
               VALUES (?, ?);
            `,
            [responseResult.insertId, reason]
         );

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
