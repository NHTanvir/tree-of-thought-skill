import { main } from "./cli.ts";

main(process.argv.slice(2), {
	env: process.env,
	stdout: (s) => process.stdout.write(`${s}\n`),
	stderr: (s) => process.stderr.write(`${s}\n`),
}).then(
	(code) => {
		process.exitCode = code;
	},
	(err) => {
		process.stderr.write(`${err instanceof Error ? (err.stack ?? err.message) : String(err)}\n`);
		process.exitCode = 1;
	},
);
