// Copies the methods of each part's prototype onto a class's prototype, so they are its own
// methods as if written in the class. A name defined twice throws.
/** @param {{ target: Function, parts: Function[] }} params */
export const mixMethods = ({ target, parts }) => {
  for (const part of parts) {
    for (const name of Object.getOwnPropertyNames(part.prototype)) {
      if (name === "constructor") continue;
      if (Object.hasOwn(target.prototype, name)) throw new Error(`${target.name}.${name} is defined twice`);
      Object.defineProperty(target.prototype, name, /** @type {PropertyDescriptor} */ (Object.getOwnPropertyDescriptor(part.prototype, name)));
    }
  }
};
