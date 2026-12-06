import mongoose from 'mongoose';
import { env } from './env.js';

let listenersBound = false;

function hasDatabaseNameInUri(uri) {
  const withoutProto = String(uri || '').replace(/^mongodb(\+srv)?:\/\//i, '');
  const slashIdx = withoutProto.indexOf('/');
  if (slashIdx === -1) return false;
  const afterSlash = withoutProto.slice(slashIdx + 1);
  const dbPart = afterSlash.split('?')[0].trim();
  return dbPart.length > 0;
}

function bindConnectionListeners() {
  if (listenersBound) return;
  listenersBound = true;

  mongoose.connection.on('disconnected', () => {
    if (env.nodeEnv !== 'test') {
      console.warn('MongoDB disconnected. Waiting for automatic reconnection...');
    }
  });

  mongoose.connection.on('reconnected', () => {
    if (env.nodeEnv !== 'test') {
      console.log('MongoDB reconnected.');
    }
  });

  mongoose.connection.on('error', (err) => {
    if (env.nodeEnv !== 'test') {
      console.error(`MongoDB runtime error: ${err.message}`);
    }
  });
}

/**
 * Connect to MongoDB (Atlas or local) using Mongoose with clear credential-free logging.
 */
export async function connectDB(uri = env.mongoUri) {
  if (!uri || uri.includes('<username>') || uri.includes('<password>') || uri.includes('<cluster-url>')) {
    throw new Error(
      'MONGO_URI in server/.env still contains placeholder values. Update server/.env with your real MongoDB Atlas connection string.'
    );
  }

  mongoose.set('strictQuery', true);
  bindConnectionListeners();

  const options = {
    serverSelectionTimeoutMS: 10000,
    ...(hasDatabaseNameInUri(uri) ? {} : { dbName: 'spotifyJam' }),
  };

  try {
    const conn = await mongoose.connect(uri, options);
    if (env.nodeEnv !== 'test') {
      console.log(
        `MongoDB connected (db=${conn.connection.name}, host=${conn.connection.host})`
      );
    }
    return mongoose.connection;
  } catch (err) {
    console.error(`MongoDB connection failed: ${err.message}`);
    if (err.name === 'MongooseServerSelectionError') {
      console.error(
        'Hint: Verify your internet connection, check MongoDB Atlas Network Access (allow your IP or 0.0.0.0/0 for testing), and confirm MONGO_URI in server/.env.'
      );
    } else if (/auth/i.test(err.message)) {
      console.error(
        'Hint: Check your MongoDB Atlas database username and password in server/.env (URL-encode special characters like @, :, / in passwords).'
      );
    }
    throw err;
  }
}
