// A única porta para o firebase-admin: o resto do servidor e os testes importam daqui.
// O firebase-admin não passa pelas regras do Firestore, então quem confere permissão aqui é o nosso código.
import { initializeApp } from 'firebase-admin/app';
import { FieldPath, FieldValue, getFirestore, Timestamp, type DocumentData, type DocumentSnapshot, type Firestore } from 'firebase-admin/firestore';

export { FieldPath, FieldValue, getFirestore, initializeApp, Timestamp };
export type { DocumentData, DocumentSnapshot, Firestore };
