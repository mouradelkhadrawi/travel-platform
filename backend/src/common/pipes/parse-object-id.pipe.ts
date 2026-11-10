import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';
import { isValidObjectId } from 'mongoose';

/** Rejects malformed :id params with 400 instead of letting Mongo throw. Usage: @Param('id', ParseObjectIdPipe) */
@Injectable()
export class ParseObjectIdPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (!isValidObjectId(value)) throw new BadRequestException(`"${value}" is not a valid id`);
    return value;
  }
}
