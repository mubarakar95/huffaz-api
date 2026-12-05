import { OnGatewayInit, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { JwtService } from '@nestjs/jwt';
import type { Namespace } from 'socket.io';
import { toAuthUser } from '../auth/auth.guard.js';
import type { TokenPayload } from '../auth/auth.guard.js';
import type { Student } from '../database/entities.js';

/** Live updates. A socket only hears about students its owner may see. */
@WebSocketGateway({ namespace: 'live' })
export class LiveGateway implements OnGatewayInit {
  @WebSocketServer() private server: Namespace;

  constructor(private readonly jwt: JwtService) {}

  afterInit(server: Namespace) {
    server.use(async (socket, next) => {
      try {
        const user = toAuthUser(await this.jwt.verifyAsync<TokenPayload>(String(socket.handshake.auth.token)));
        // Joined before the connection completes, so no event can slip past.
        await socket.join(user.role === 'admin' ? `institution:${user.institutionId}` : `user:${user.id}`);
        next();
      } catch {
        next(new Error('unauthorised'));
      }
    });
  }

  lessonLogged(student: Student, event: { studentId: string; day: string; track: string; pages: number }) {
    const rooms = [`institution:${student.institutionId}`];
    for (const id of [student.teacherId, student.parentId]) if (id) rooms.push(`user:${id}`);
    this.server.to(rooms).emit('lesson.logged', event);
  }
}
