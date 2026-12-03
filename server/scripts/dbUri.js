// Prints the MONGO_URI from server/.env (used by the backup and restore scripts).
import 'dotenv/config';
process.stdout.write(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/nba_tracker');
