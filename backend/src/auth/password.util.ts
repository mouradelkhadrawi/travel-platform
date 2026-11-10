import * as bcrypt from 'bcryptjs';

/** ACC-01: at least 8 characters, including at least one letter and one digit. */
export const PASSWORD_REGEX = /^(?=.*[A-Za-z])(?=.*\d).{8,72}$/;
export const PASSWORD_MESSAGE = 'Password must be at least 8 characters and include at least one letter and one digit';

const ROUNDS = 12; // bcrypt salts automatically (GEN-13)

export const hashPassword = (plain: string) => bcrypt.hash(plain, ROUNDS);
export const verifyPassword = (plain: string, hash: string) => bcrypt.compare(plain, hash);
