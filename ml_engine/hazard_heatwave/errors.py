class HeatwavePipelineError(Exception):
    pass

class InvalidInputError(HeatwavePipelineError):
    pass

class DataNotAvailableError(HeatwavePipelineError):
    pass
