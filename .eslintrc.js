module.exports = {
    ignorePatterns: ["/docs/"],
    extends: [
        "nstarter",
        "nstarter/typescript",
    ],
    rules: {},
    globals: {
        Constructor: "readable",
        NodeJS: "readable"
    },
    parserOptions: {
        project: true,
        tsconfigRootDir: __dirname,
        warnOnUnsupportedTypeScriptVersion: false
    }
};
