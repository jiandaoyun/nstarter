import { createPromptModule } from 'inquirer';

export const prompt = createPromptModule({
    output: process.stderr
});
