module.exports = {
    extends: [
        "nstarter",
        "nstarter/typescript",
    ],
    parserOptions: {
        tsconfigRootDir: __dirname
    },
    rules: {
        "max-lines-per-function": "off",
        "no-console": "error"
    },
    globals: {
        Constructor: "readable",
        Callback: "readable"
    }
};
