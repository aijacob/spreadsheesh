"""Builds the sample workbooks. LibreOffice calculates them once, so each file carries saved answers to check against."""
import datetime, os, shutil, subprocess, sys, tempfile
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill, Border, Side
from openpyxl.worksheet.datavalidation import DataValidation

HERE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'samples')
INPUT = PatternFill('solid', fgColor='FFF4C2'); BLUE = Font(name='Calibri', size=11, color='0000FF'); LINE = Border(bottom=Side(style='thin', color='D9D9D9'))

def sheet(wb, name, title, widths, first=False):
    ws = wb.active if first else wb.create_sheet()
    ws.title = name
    for col, w in widths.items(): ws.column_dimensions[col].width = w
    if title: ws['B2'] = title; ws['B2'].font = Font(size=18, bold=True)
    ws.sheet_view.showGridLines = False
    return ws

def field(ws, row, label, value, fmt=None, unit=None):
    ws[f'B{row}'] = label; c = ws[f'C{row}']; c.value = value; c.fill = INPUT; c.font = BLUE; c.alignment = Alignment(horizontal='right')
    if fmt: c.number_format = fmt
    if unit: ws[f'D{row}'] = unit

def head(ws, row, text): ws[f'B{row}'] = text; ws[f'B{row}'].font = Font(size=12, bold=True)

def result(ws, row, label, formula, fmt, big=False):
    ws[f'B{row}'] = label; c = ws[f'C{row}']; c.value = formula; c.number_format = fmt
    for x in (ws[f'B{row}'], c): x.font = Font(size=16 if big else 11, bold=big)

def rule(ws, cell, **kw): dv = DataValidation(**kw); ws.add_data_validation(dv); dv.add(cell)

def website():
    wb = Workbook(); q = sheet(wb, 'Quote', 'Website quote', {'A': 3, 'B': 30, 'C': 18, 'D': 14}, True)
    head(q, 4, 'Your website')
    field(q, 5, 'Pages', 8); field(q, 6, 'Design', 'Custom'); field(q, 7, 'Languages', 2); field(q, 8, 'Online shop', 'No')
    head(q, 10, 'Timing and care')
    field(q, 11, 'Start date', datetime.date(2027, 1, 11), 'd mmm yyyy'); field(q, 12, 'Rush delivery', 'No'); field(q, 13, 'Care plan', 6, None, 'months')
    rule(q, 'C5', type='whole', operator='between', formula1='1', formula2='60', promptTitle='Pages', prompt='Between 1 and 60')
    rule(q, 'C6', type='list', formula1='Rates!$A$5:$A$7'); rule(q, 'C7', type='whole', operator='between', formula1='1', formula2='6')
    rule(q, 'C8', type='list', formula1='"Yes,No"'); rule(q, 'C12', type='list', formula1='"Yes,No"'); rule(q, 'C13', type='whole', operator='between', formula1='0', formula2='24')
    head(q, 15, 'Price')
    result(q, 16, 'Design and build', '=C5*VLOOKUP(C6,Rates!A5:C7,2,FALSE)*(1+(C7-1)*Rates!B10)', '"AED" #,##0')
    result(q, 17, 'Shop setup', '=IF(C8="Yes",Rates!B11,0)', '"AED" #,##0'); result(q, 18, 'Rush fee', '=IF(C12="Yes",ROUND((C16+C17)*Rates!B12,-1),0)', '"AED" #,##0')
    result(q, 19, 'Care plan total', '=C13*Rates!B13', '"AED" #,##0')
    result(q, 21, 'Total price', '=SUM(C16:C19)', '"AED" #,##0', True)
    result(q, 22, 'Deposit to start', '=ROUND(C21*Rates!B14,0)', '"AED" #,##0')
    result(q, 23, 'Ready by', '=WORKDAY(C11,ROUNDUP((5+C5*VLOOKUP(C6,Rates!A5:C7,3,FALSE)+IF(C8="Yes",8,0))*IF(C12="Yes",0.6,1),0))', 'd mmm yyyy')
    r = sheet(wb, 'Rates', None, {'A': 26, 'B': 14, 'C': 16}); r['A1'] = 'Price list'; r['A1'].font = Font(size=14, bold=True)
    for i, row in enumerate([('Design', 'Per page', 'Days per page'), ('Template', 350, 0.5), ('Custom', 700, 1), ('Premium', 1200, 1.75)]):
        for j, v in enumerate(row): r.cell(4 + i, 1 + j, v)
    for i, (k, v) in enumerate([('Extra language', 0.35), ('Shop setup', 6500), ('Rush', 0.25), ('Care per month', 450), ('Deposit', 0.5)]): r.cell(10 + i, 1, k); r.cell(10 + i, 2, v)
    r.sheet_state = 'hidden'
    c = sheet(wb, 'Internal costs', None, {'A': 30, 'B': 14}); c['A1'] = 'Not for clients'; c['A1'].font = Font(bold=True)
    for i, (k, v) in enumerate([('Designer day cost', 610), ('Developer day cost', 740), ('Target margin', 0.42), ('Lowest price we accept', 3900)]): c.cell(3 + i, 1, k); c.cell(3 + i, 2, v)
    c['A8'] = 'Margin on this quote'; c['B8'] = '=1-(Quote!C5*(B3+B4)*0.6)/Quote!C21'; c.sheet_state = 'hidden'
    wb.properties.title = 'Website quote'; wb.properties.creator = 'Old Port'; return wb

def loan():
    wb = Workbook(); s = sheet(wb, 'Home loan', 'Home loan calculator', {'A': 3, 'B': 30, 'C': 18, 'D': 12}, True)
    field(s, 4, 'Property price', 1500000, '"AED" #,##0'); field(s, 5, 'Down payment', 0.2, '0%'); field(s, 6, 'Interest rate', 0.0425, '0.00%'); field(s, 7, 'Loan length', 25, None, 'years')
    rule(s, 'C5', type='decimal', operator='between', formula1='0', formula2='0.95'); rule(s, 'C6', type='decimal', operator='between', formula1='0', formula2='0.3'); rule(s, 'C7', type='whole', operator='between', formula1='1', formula2='40')
    result(s, 9, 'Loan amount', '=C4*(1-C5)', '"AED" #,##0'); result(s, 11, 'Monthly payment', '=IF(C6=0,C9/(C7*12),-PMT(C6/12,C7*12,C9))', '"AED" #,##0', True)
    result(s, 12, 'Total interest', '=C11*C7*12-C9', '"AED" #,##0'); result(s, 13, 'Total paid to the bank', '=C11*C7*12', '"AED" #,##0'); result(s, 14, 'Income needed', '=C11/0.5', '"AED" #,##0" a month"')
    wb.properties.title = 'Home loan calculator'; wb.properties.creator = 'Old Port'; return wb

def rate():
    wb = Workbook(); s = sheet(wb, 'Day rate', 'Freelance day rate', {'A': 3, 'B': 34, 'C': 16, 'D': 14}, True)
    head(s, 4, 'What you need'); field(s, 5, 'Take-home pay per month', 18000, '"AED" #,##0'); field(s, 6, 'Business costs per month', 2500, '"AED" #,##0'); field(s, 7, 'Safety margin', 0.15, '0%')
    head(s, 9, 'How you work'); field(s, 10, 'Weeks off per year', 6, None, 'weeks'); field(s, 11, 'Days worked per week', 5, None, 'days'); field(s, 12, 'Share of days you can bill', 0.6, '0%')
    rule(s, 'C10', type='whole', operator='between', formula1='0', formula2='40'); rule(s, 'C11', type='decimal', operator='between', formula1='0.5', formula2='7'); rule(s, 'C12', type='decimal', operator='between', formula1='0.05', formula2='1')
    result(s, 14, 'Billable days per year', '=ROUND((52-C10)*C11*C12,0)', '0'); result(s, 15, 'Day rate', '=CEILING((C5+C6)*12*(1+C7)/C14,10)', '"AED" #,##0', True); result(s, 16, 'Hourly rate', '=C15/8', '"AED" #,##0'); result(s, 17, 'Invoiced per year', '=C15*C14', '"AED" #,##0')
    wb.properties.title = 'Freelance day rate'; wb.properties.creator = 'Old Port'; return wb

tmp = tempfile.mkdtemp(); os.makedirs(HERE, exist_ok=True)
for name, make in {'website-quote': website, 'home-loan': loan, 'day-rate': rate}.items():
    src = os.path.join(tmp, f'{name}.xlsx'); make().save(src)
    subprocess.run(['soffice', f'-env:UserInstallation=file://{tmp}/profile', '--headless', '--convert-to', 'xlsx:Calc MS Excel 2007 XML', '--outdir', os.path.join(tmp, 'out'), src], check=True, stdout=subprocess.DEVNULL)
    shutil.copy(os.path.join(tmp, 'out', f'{name}.xlsx'), os.path.join(HERE, f'{name}.xlsx')); print(name)
shutil.rmtree(tmp)
