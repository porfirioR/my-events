import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { BaseAccessService } from './base-access.service';
import { DbContextService } from './db-context.service';
import { DatabaseColumns, TableEnum } from '../../../utility/enums';
import { ISentReminderAccessService } from '../../contract/reminders';

const PAGE_SIZE = 1000;

// Avisos semanales ya enviados por email (#311)
@Injectable()
export class SentReminderAccessService extends BaseAccessService implements ISentReminderAccessService {
  constructor(dbContextService: DbContextService) {
    super(dbContextService);
  }

  public getKeys = async (userId: number): Promise<Set<string>> => {
    const keys = new Set<string>();
    for (let offset = 0; ; offset += PAGE_SIZE) {
      const { data, error } = await this.dbContext
        .from(TableEnum.SentReminders)
        .select('reminderkey')
        .eq(DatabaseColumns.UserId, userId)
        .order(DatabaseColumns.EntityId, { ascending: true })
        .range(offset, offset + PAGE_SIZE - 1);

      if (error) throw new InternalServerErrorException(error.message);
      const rows = (data ?? []) as { reminderkey: string }[];
      rows.forEach(row => keys.add(row.reminderkey));
      if (rows.length < PAGE_SIZE) return keys;
    }
  };

  public record = async (userId: number, keys: string[], sentAt: string): Promise<void> => {
    if (keys.length === 0) return;
    const { error } = await this.dbContext
      .from(TableEnum.SentReminders)
      .upsert(
        keys.map(key => ({ userid: userId, reminderkey: key, sentat: sentAt })),
        { onConflict: 'userid,reminderkey', ignoreDuplicates: true },
      );

    if (error) throw new InternalServerErrorException(error.message);
  };
}
