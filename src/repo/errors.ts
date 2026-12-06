/** Validation error whose message is shown to the user as-is (in Indonesian). */
export class UserError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UserError';
    // Keeps instanceof working when the code is compiled to older targets.
    Object.setPrototypeOf(this, UserError.prototype);
  }
}
