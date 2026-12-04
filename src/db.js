import { MongoClient } from 'mongodb';

let client = null;
let db = null;

export async function connectDB() {
  if (db) return db;

  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error('Missing MONGODB_URI in environment variables.');
  }

  client = new MongoClient(uri, {
    maxPoolSize: 20,
    serverSelectionTimeoutMS: 8000,
  });

  await client.connect();
  db = client.db();

  await ensureIndexes(db);
  console.log(`[DB] Connected to MongoDB database: ${db.databaseName}`);
  return db;
}

// async function dropIndexIfExists(database, collectionName, indexName) {
//   try {
//     await database.collection(collectionName).dropIndex(indexName);
//   } catch (err) {
//     // Ignore if collection or index does not exist (codes 26 = NamespaceNotFound, 27 = IndexNotFound)
//     if (err.code !== 26 && err.code !== 27) {
//       console.warn(`[DB] Could not drop ${collectionName}.${indexName}:`, err.message);
//     }
//   }
// }

async function ensureIndexes(database) {
  // Remove Stage 3A placeholder indexes so flattened app documents never hit E11000 on null fields
//   await Promise.all([
//     dropIndexIfExists(database, 'quizzes', 'quizId_1'),
//     dropIndexIfExists(database, 'questionBanks', 'bankId_1'),
//     dropIndexIfExists(database, 'questionBanks', 'testCode_1'),
//     dropIndexIfExists(database, 'groups', 'groupId_1'),
//     dropIndexIfExists(database, 'results', 'resultId_1'),
//     dropIndexIfExists(database, 'results', 'testCode_1_playerEmail_1'),
//     dropIndexIfExists(database, 'hostProfiles', 'hostEmail_1'),
//   ]);

  // Real indexes matching the actual document fields for analytics and future reuse
  await Promise.all([
    database.collection('roles').createIndex({ email: 1 }, { unique: true }),
    database.collection('quizzes').createIndex({ owner: 1, updatedAt: -1 }),
    database.collection('results').createIndex({ savedAt: -1 }),
    database.collection('results').createIndex({ code: 1 }),
    database.collection('attempts').createIndex({ source: 1, quizId: 1 }),
    database.collection('attempts').createIndex({ testId: 1, email: 1 }),
    database.collection('groups').createIndex({ name: 1 }),
    database.collection('crossroads').createIndex({ contestId: 1, email: 1 }),
  ]);
}

export function getDB() {
  if (!db) {
    throw new Error('Database not initialized. Call connectDB() first.');
  }
  return db;
}

export function getClient() {
  if (!client) {
    throw new Error('MongoClient not initialized. Call connectDB() first.');
  }
  return client;
}

export async function closeDB() {
  if (client) {
    await client.close();
    client = null;
    db = null;
    console.log('[DB] MongoDB connection closed.');
  }
}