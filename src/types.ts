export interface RoomUser {
  id: string;
  name: string;
  isMuted?: boolean;
}

export type ConnectionStatus = 
  | 'idle' 
  | 'joining'
  | 'in-room' 
  | 'connecting-peer' 
  | 'connected-peer' 
  | 'disconnected'
  | 'failed';

export interface SignalMessage {
  type: 'offer' | 'answer' | 'ice-candidate';
  senderId: string;
}

export interface ActivityLog {
  id: string;
  timestamp: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'error';
}
