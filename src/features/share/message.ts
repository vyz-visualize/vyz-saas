// A mensagem pronta do "Compartilhar dashboard" e o endereço do "ver no app". As regras ficam em
// packages/shared/src/share.ts, porque o app manda a mesma mensagem.

export { appPathOf, appUrlOf, firstName, shareMessage, type ShareMessageInput } from "@vyz/shared";
